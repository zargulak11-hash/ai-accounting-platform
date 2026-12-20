"""Rate limits (shared PostgreSQL buckets) and account-enumeration protections (Module 01.1, N-3)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.rate_limit import Policies, RateLimitedError, RateLimiter, RatePolicy, purge_expired_buckets
from app.models.security import RateLimitBucket
from app.services.auth_errors import AccountLockedError, InvalidCredentialsError
from app.services.auth_service import AuthService, ClientInfo
from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, create_business, make_user, random_phone, register

pytestmark = pytest.mark.db

POLICY = RatePolicy("test_policy", 3, 60)


def _error(response: Any) -> tuple[int, str, str]:
    body = response.json()["error"]
    return response.status_code, body["code"], body["message"]


class TestRateLimiter:
    def test_counts_limits_and_window_reset(self, db_session: Session) -> None:
        limiter, now = RateLimiter(db_session), datetime.now(UTC)
        for _ in range(3):
            limiter.enforce(POLICY, "203.0.113.1", now)
        with pytest.raises(RateLimitedError) as limited:
            limiter.enforce(POLICY, "203.0.113.1", now)
        assert 0 < int(limited.value.headers["Retry-After"]) <= 60  # type: ignore[index]
        limiter.enforce(POLICY, "203.0.113.2", now)  # other subjects are independent
        limiter.enforce(POLICY, "203.0.113.1", now + timedelta(seconds=61))  # new window
        assert limiter.peek(POLICY, "203.0.113.1", now + timedelta(seconds=61)).count == 1

    def test_subjects_are_stored_only_as_keyed_hashes(self, db_session: Session) -> None:
        phone = "+992901112233"
        RateLimiter(db_session).hit(POLICY, phone, datetime.now(UTC))
        keys = db_session.scalars(select(RateLimitBucket.key)).all()
        assert keys
        assert all("992901112233" not in key for key in keys)

    def test_purge_expired(self, db_session: Session) -> None:
        now = datetime.now(UTC)
        RateLimiter(db_session).hit(POLICY, "old", now - timedelta(seconds=120))
        RateLimiter(db_session).hit(POLICY, "fresh", now)
        assert purge_expired_buckets(db_session, now) == 1


class TestLoginEnumeration:
    def test_unknown_and_known_numbers_lock_identically(self, client: TestClient) -> None:
        """E2 fix: 429 ACCOUNT_TEMPORARILY_LOCKED no longer reveals that a number has an account."""
        known = register(client).phone
        unknown = random_phone()
        outcomes = {}
        for phone in (known, unknown):
            outcomes[phone] = [
                _error(client.post("/api/v1/auth/login", json={"phone": phone, "password": "Wrong-pass-0"}))
                for _ in range(6)
            ]
        assert outcomes[known] == outcomes[unknown]
        assert [status for status, _, _ in outcomes[known]] == [401, 401, 401, 401, 429, 429]
        assert outcomes[known][-1][1] == "ACCOUNT_TEMPORARILY_LOCKED"

    def test_phone_ceiling_across_addresses(
        self, db_session: Session, audit: InMemoryAuditRecorder, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """L-1: rotating IP addresses does not give unlimited guesses for one phone number."""
        monkeypatch.setattr(Policies, "LOGIN_FAILURES_PHONE", RatePolicy("login_fail_phone", 3, 3600))
        user = make_user(db_session)
        service = AuthService(db_session, audit)
        for i in range(2):
            with pytest.raises(InvalidCredentialsError):
                service.login(user.phone, "Wrong-pass-0", ClientInfo(ip_address=f"198.51.100.{i}"))
        with pytest.raises(AccountLockedError):
            service.login(user.phone, "Wrong-pass-0", ClientInfo(ip_address="198.51.100.50"))
        with pytest.raises(AccountLockedError):
            service.login(user.phone, DEFAULT_PASSWORD, ClientInfo(ip_address="198.51.100.99"))

    def test_successful_sign_in_resets_the_counters(
        self, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        user = make_user(db_session)
        service = AuthService(db_session, audit)
        client = ClientInfo(ip_address="198.51.100.10")
        for _ in range(4):
            with pytest.raises(InvalidCredentialsError):
                service.login(user.phone, "Wrong-pass-0", client)
        service.login(user.phone, DEFAULT_PASSWORD, client)
        for _ in range(4):  # a fresh allowance, not one attempt left
            with pytest.raises(InvalidCredentialsError):
                service.login(user.phone, "Wrong-pass-0", client)

    def test_per_address_request_limit(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(Policies, "LOGIN_IP", RatePolicy("login_ip", 2, 900))
        payload = {"phone": random_phone(), "password": "Wrong-pass-0"}
        statuses = [client.post("/api/v1/auth/login", json=payload).status_code for _ in range(3)]
        assert statuses == [401, 401, 429]
        last = client.post("/api/v1/auth/login", json=payload)
        assert last.json()["error"]["code"] == "RATE_LIMITED"
        assert "Retry-After" in last.headers


class TestRegisterLimits:
    def test_register_limit_per_address(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(Policies, "REGISTER_IP", RatePolicy("register_ip", 2, 3600))
        register(client)
        register(client)
        payload = {"phone": random_phone(), "password": DEFAULT_PASSWORD, "full_name": "Third One"}
        response = client.post("/api/v1/auth/register", json=payload)
        assert response.status_code == 429
        assert response.json()["error"]["code"] == "RATE_LIMITED"


class TestStaffCreationEnumeration:
    def test_seller_creation_cannot_probe_numbers_while_staff_is_hidden(
        self, settings_env: Any, client: TestClient
    ) -> None:
        """E7: with staff accounts hidden, POST /members answers the same for any number."""
        owner = register(client)
        business = create_business(client, owner)
        existing = register(client).phone
        settings_env(staff_accounts_enabled="false")
        results = set()
        for phone in (existing, random_phone()):
            response = client.post(
                f"/api/v1/businesses/{business['id']}/members",
                json={"phone": phone, "full_name": "Probe Probe", "temporary_password": "Temp-pass-9"},
                headers=owner.headers,
            )
            results.add(_error(response))
        assert results == {(404, "FEATURE_NOT_AVAILABLE", "This feature is not available.")}
