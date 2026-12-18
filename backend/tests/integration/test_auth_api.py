"""HTTP tests: /auth and /me endpoints."""

import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.user import AuthSession
from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, create_business, login, random_phone, register

pytestmark = pytest.mark.db


class TestRegisterAndLogin:
    def test_register_returns_user_and_tokens(self, client: TestClient) -> None:
        response = client.post(
            "/api/v1/auth/register",
            json={"phone": "+992 90 555 44 33", "password": DEFAULT_PASSWORD, "full_name": "Rustam Karimov"},
        )
        assert response.status_code == 201
        body = response.json()
        assert body["user"]["phone"] == "+992905554433"
        assert body["user"]["preferred_language"] == "tg"
        assert body["user"]["must_change_password"] is False
        assert "password_hash" not in body["user"]
        tokens = body["tokens"]
        assert tokens["token_type"] == "bearer"
        assert tokens["access_token_expires_in"] == 900
        assert tokens["refresh_token"]

    def test_register_errors(self, client: TestClient) -> None:
        phone = random_phone()
        register(client, phone=phone)
        duplicate = client.post(
            "/api/v1/auth/register",
            json={"phone": phone, "password": DEFAULT_PASSWORD, "full_name": "Again Me"},
        )
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "PHONE_ALREADY_REGISTERED"

        weak = client.post(
            "/api/v1/auth/register",
            json={"phone": random_phone(), "password": "1234", "full_name": "Weak Pw"},
        )
        assert weak.status_code == 422
        assert weak.json()["error"]["code"] == "WEAK_PASSWORD"
        assert weak.json()["error"]["details"][0]["field"] == "password"

        invalid = client.post("/api/v1/auth/register", json={"phone": "123", "full_name": ""})
        assert invalid.status_code == 422
        fields = {d["field"] for d in invalid.json()["error"]["details"]}
        assert fields == {"phone", "password", "full_name"}

    def test_login_success_and_generic_failure(self, client: TestClient) -> None:
        user = register(client)
        ok = client.post("/api/v1/auth/login", json={"phone": user.phone, "password": DEFAULT_PASSWORD})
        assert ok.status_code == 200
        for payload in (
            {"phone": user.phone, "password": "Wrong-pass-0"},
            {"phone": "+992000000000", "password": DEFAULT_PASSWORD},
        ):
            response = client.post("/api/v1/auth/login", json=payload)
            assert response.status_code == 401
            assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"
            assert response.json()["error"]["message"] == "The phone number or password is incorrect."

    def test_lockout_returns_429_with_retry_after(
        self, client: TestClient, audit: InMemoryAuditRecorder
    ) -> None:
        user = register(client)
        statuses = [
            client.post(
                "/api/v1/auth/login", json={"phone": user.phone, "password": "Wrong-pass-0"}
            ).status_code
            for _ in range(5)
        ]
        assert statuses == [401, 401, 401, 401, 429]
        locked = client.post("/api/v1/auth/login", json={"phone": user.phone, "password": DEFAULT_PASSWORD})
        assert locked.status_code == 429
        assert locked.json()["error"]["code"] == "ACCOUNT_TEMPORARILY_LOCKED"
        assert int(locked.headers["Retry-After"]) > 0


class TestTokens:
    def test_refresh_rotation_and_reuse_detection(self, client: TestClient, db_session: Session) -> None:
        user = register(client)
        first = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert first.status_code == 200
        new_tokens = first.json()
        assert new_tokens["refresh_token"] != user.refresh_token

        # Module 01.1 (N-1): a repeat within the grace window (a second tab, a lost response) is answered
        # with the SAME new refresh token instead of ending the session.
        retry = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert retry.status_code == 200
        assert retry.json()["refresh_token"] == new_tokens["refresh_token"]

        # Outside the grace window the old token is treated as stolen.
        db_session.execute(
            update(AuthSession)
            .where(AuthSession.user_id == uuid.UUID(user.id))
            .values(rotated_at=AuthSession.rotated_at - timedelta(seconds=60))
        )
        replay = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert replay.status_code == 401
        assert replay.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"
        # Reuse ended the session, so even the newest tokens no longer work.
        me = client.get("/api/v1/me", headers={"Authorization": f"Bearer {new_tokens['access_token']}"})
        assert me.status_code == 401
        assert me.json()["error"]["code"] == "SESSION_ENDED"

    def test_logout(self, client: TestClient) -> None:
        user = register(client)
        assert (
            client.post("/api/v1/auth/logout", json={"refresh_token": user.refresh_token}).status_code == 204
        )
        assert (
            client.post("/api/v1/auth/logout", json={"refresh_token": user.refresh_token}).status_code == 204
        )
        assert client.get("/api/v1/me", headers=user.headers).status_code == 401
        refresh = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert refresh.status_code == 401


class TestMe:
    def test_me_lists_my_businesses(self, client: TestClient) -> None:
        user = register(client)
        business = create_business(client, user)
        body = client.get("/api/v1/me", headers=user.headers).json()
        assert body["phone"] == user.phone
        assert body["businesses"] == [
            {
                "business_id": business["id"],
                "business_name": "Dilshod Market",
                "business_status": "active",
                "role": "owner",
                "status": "active",
            }
        ]

    def test_update_me(self, client: TestClient) -> None:
        user = register(client)
        response = client.patch(
            "/api/v1/me",
            json={"full_name": "Rustam K.", "email": "Rustam@Example.TJ", "preferred_language": "ru"},
            headers=user.headers,
        )
        assert response.status_code == 200
        body = response.json()
        assert (body["full_name"], body["email"], body["preferred_language"]) == (
            "Rustam K.",
            "rustam@example.tj",
            "ru",
        )
        phone_change = client.patch("/api/v1/me", json={"phone": "+992900000001"}, headers=user.headers)
        assert phone_change.status_code == 422

    def test_change_password(self, client: TestClient) -> None:
        user = register(client)
        other_device = login(client, user.phone, DEFAULT_PASSWORD)
        response = client.post(
            "/api/v1/me/change-password",
            json={"current_password": DEFAULT_PASSWORD, "new_password": "Brand-new-pass-2"},
            headers=user.headers,
        )
        assert response.status_code == 204
        assert client.get("/api/v1/me", headers=user.headers).status_code == 200
        assert client.get("/api/v1/me", headers=other_device.headers).status_code == 401
        login(client, user.phone, "Brand-new-pass-2")

        wrong = client.post(
            "/api/v1/me/change-password",
            json={"current_password": "nope-nope-1", "new_password": "Another-pass-3"},
            headers=user.headers,
        )
        assert wrong.status_code == 422
        assert wrong.json()["error"]["code"] == "INVALID_CURRENT_PASSWORD"
