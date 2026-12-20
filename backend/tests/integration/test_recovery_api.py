"""HTTP tests: password recovery by SMS code (fake provider) and support-assisted reset (Directive §20)."""

import re
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.core.sms import FakeSmsSender
from app.models.security import PasswordRecoveryChallenge
from app.models.user import User
from app.services.recovery_service import RecoveryService
from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, login, random_phone, register

pytestmark = pytest.mark.db

REQUEST = "/api/v1/auth/password-recovery/request"
VERIFY = "/api/v1/auth/password-recovery/verify"
RESET = "/api/v1/auth/password-recovery/reset"
NEW_PASSWORD = "Recovered-pass-7"


def _code(outbox: FakeSmsSender, phone: str) -> str:
    match = re.search(r"\b(\d{6})\b", outbox.messages_to(phone)[-1].body)
    assert match is not None
    return match.group(1)


def _reset_token(client: TestClient, outbox: FakeSmsSender, phone: str) -> str:
    assert client.post(REQUEST, json={"phone": phone}).status_code == 202
    response = client.post(VERIFY, json={"phone": phone, "code": _code(outbox, phone)})
    assert response.status_code == 200, response.text
    token: str = response.json()["reset_token"]
    return token


class TestUnavailable:
    def test_disabled_provider_is_503_for_everyone(self, client: TestClient) -> None:
        user = register(client)
        for phone in (user.phone, random_phone(), "garbage"):
            response = client.post(REQUEST, json={"phone": phone})
            assert response.status_code == 503
            assert response.json()["error"]["code"] == "RECOVERY_UNAVAILABLE"
        assert (
            client.get("/api/v1/me", headers=user.headers).json()["features"]["password_recovery_sms"]
            is False
        )


class TestRecoveryFlow:
    def test_full_flow_resets_password_and_ends_sessions(
        self, fake_sms: FakeSmsSender, client: TestClient, audit: InMemoryAuditRecorder
    ) -> None:
        user = register(client)
        other_device = login(client, user.phone, DEFAULT_PASSWORD)
        token = _reset_token(client, fake_sms, user.phone)

        weak = client.post(RESET, json={"reset_token": token, "new_password": "123"})
        assert weak.status_code == 422  # policy failure does not burn the token
        assert (
            client.post(RESET, json={"reset_token": token, "new_password": NEW_PASSWORD}).status_code == 204
        )

        for device in (user, other_device):
            assert client.get("/api/v1/me", headers=device.headers).status_code == 401
        login(client, user.phone, NEW_PASSWORD)
        reused = client.post(RESET, json={"reset_token": token, "new_password": "Another-pass-8"})
        assert reused.status_code == 400
        assert reused.json()["error"]["code"] == "INVALID_RESET_TOKEN"
        assert {
            "auth.password_recovery_requested",
            "auth.password_recovery_verified",
            "user.password_reset_by_recovery",
        } <= set(audit.actions())
        assert all(set(e.changes) <= {"password"} for e in audit.events)

    def test_known_and_unknown_numbers_look_identical(
        self, fake_sms: FakeSmsSender, client: TestClient, db_session: Session
    ) -> None:
        user = register(client)
        unknown = random_phone()
        known_response = client.post(REQUEST, json={"phone": user.phone})
        unknown_response = client.post(REQUEST, json={"phone": unknown})
        malformed = client.post(REQUEST, json={"phone": "not a phone"})
        assert known_response.status_code == unknown_response.status_code == malformed.status_code == 202
        assert (
            known_response.json()
            == unknown_response.json()
            == malformed.json()
            == {"resend_after_seconds": 60}
        )
        assert len(fake_sms.messages_to(user.phone)) == 1
        assert fake_sms.messages_to(unknown) == []
        rows = db_session.scalars(select(PasswordRecoveryChallenge)).all()
        assert len(rows) == 3
        assert sum(r.user_id is None for r in rows) == 2
        wrong = client.post(VERIFY, json={"phone": unknown, "code": "123456"})
        assert wrong.status_code == 400
        assert wrong.json()["error"]["code"] == "INVALID_RECOVERY_CODE"

    def test_code_is_stored_hashed_and_attempts_are_limited(
        self, fake_sms: FakeSmsSender, client: TestClient, db_session: Session
    ) -> None:
        user = register(client)
        client.post(REQUEST, json={"phone": user.phone})
        code = _code(fake_sms, user.phone)
        challenge = db_session.scalars(select(PasswordRecoveryChallenge)).one()
        assert code not in challenge.code_hash
        assert len(challenge.code_hash) == 64
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            response = client.post(VERIFY, json={"phone": user.phone, "code": wrong})
            assert response.json()["error"]["code"] == "INVALID_RECOVERY_CODE"
        locked = client.post(VERIFY, json={"phone": user.phone, "code": code})
        assert locked.status_code == 400  # the 5th wrong attempt used the code up

    def test_new_request_replaces_old_code_and_codes_expire(
        self, fake_sms: FakeSmsSender, client: TestClient, db_session: Session
    ) -> None:
        user = register(client)
        client.post(REQUEST, json={"phone": user.phone})
        first = _code(fake_sms, user.phone)
        db_session.execute(EXPIRE_RESEND_BUCKETS)
        client.post(REQUEST, json={"phone": user.phone})
        second = _code(fake_sms, user.phone)
        if first != second:
            assert client.post(VERIFY, json={"phone": user.phone, "code": first}).status_code == 400
        db_session.execute(
            update(PasswordRecoveryChallenge).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
        assert client.post(VERIFY, json={"phone": user.phone, "code": second}).status_code == 400

    def test_resend_limit(self, fake_sms: FakeSmsSender, client: TestClient) -> None:
        phone = random_phone()  # the limit applies to unknown numbers too
        assert client.post(REQUEST, json={"phone": phone}).status_code == 202
        again = client.post(REQUEST, json={"phone": phone})
        assert again.status_code == 429
        assert again.json()["error"]["code"] == "RATE_LIMITED"
        assert int(again.headers["Retry-After"]) > 0

    def test_inactive_account_gets_no_sms(
        self, fake_sms: FakeSmsSender, client: TestClient, db_session: Session
    ) -> None:
        user = register(client)
        db_session.execute(update(User).where(User.phone == user.phone).values(is_active=False))
        assert client.post(REQUEST, json={"phone": user.phone}).status_code == 202
        assert fake_sms.messages_to(user.phone) == []


class TestSupportReset:
    def test_support_reset_issues_temporary_password(
        self, client: TestClient, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        user = register(client)
        service = RecoveryService(db_session, audit, FakeSmsSender())
        with pytest.raises(ValueError, match="case reference"):
            service.support_reset(user.phone, "  ")
        with pytest.raises(LookupError):
            service.support_reset(random_phone(), "SUP-1")
        temporary = service.support_reset(user.phone, "SUP-2026-0001")
        assert client.get("/api/v1/me", headers=user.headers).status_code == 401  # sessions ended
        signed_in = login(client, user.phone, temporary)
        me = client.get("/api/v1/me", headers=signed_in.headers).json()
        assert me["must_change_password"] is True
        event = next(e for e in audit.events if e.action == "user.password_reset_by_support")
        assert "SUP-2026-0001" not in str(event.changes)


# Expire the one-per-minute resend bucket so a second request can be made in the same test.
EXPIRE_RESEND_BUCKETS = text(
    "UPDATE rate_limit_buckets SET expires_at = now() - interval '1 second' WHERE key LIKE 'rec_resend:%'"
)
