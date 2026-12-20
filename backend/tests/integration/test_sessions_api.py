"""HTTP tests: device sessions — list, revoke one, revoke all others, name this device (Directive §19)."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, login, register

pytestmark = pytest.mark.db


def _sessions(client: TestClient, headers: dict[str, str]) -> list[dict[str, object]]:
    response = client.get("/api/v1/me/sessions", headers=headers)
    assert response.status_code == 200, response.text
    items: list[dict[str, object]] = response.json()["items"]
    return items


class TestSessions:
    def test_list_marks_current_and_masks_details(self, client: TestClient) -> None:
        phone_device = register(client)
        tablet = login(client, phone_device.phone, DEFAULT_PASSWORD)
        items = _sessions(client, tablet.headers)
        assert len(items) == 2
        assert [i["current"] for i in items].count(True) == 1
        first = items[0]
        assert set(first) == {
            "id",
            "client_type",
            "device_label",
            "user_agent",
            "ip_address_masked",
            "created_at",
            "last_used_at",
            "expires_at",
            "idle_expires_at",
            "current",
        }
        assert all("refresh" not in key for key in first)

    def test_revoke_one_device(self, client: TestClient, audit: InMemoryAuditRecorder) -> None:
        owner = register(client)
        lost_phone = login(client, owner.phone, DEFAULT_PASSWORD)
        lost_id = next(i["id"] for i in _sessions(client, lost_phone.headers) if i["current"])
        response = client.delete(f"/api/v1/me/sessions/{lost_id}", headers=owner.headers)
        assert response.status_code == 204
        assert client.get("/api/v1/me", headers=lost_phone.headers).status_code == 401
        refresh = client.post("/api/v1/auth/refresh", json={"refresh_token": lost_phone.refresh_token})
        assert refresh.status_code == 401
        assert client.get("/api/v1/me", headers=owner.headers).status_code == 200
        again = client.delete(f"/api/v1/me/sessions/{lost_id}", headers=owner.headers)
        assert again.status_code == 204  # idempotent
        assert "auth.session_revoked" in audit.actions()

    def test_cannot_touch_other_users_sessions(self, client: TestClient) -> None:
        alice, bob = register(client), register(client)
        bob_session = _sessions(client, bob.headers)[0]["id"]
        for target in (bob_session, uuid.uuid4()):
            response = client.delete(f"/api/v1/me/sessions/{target}", headers=alice.headers)
            assert response.status_code == 404
            assert response.json()["error"]["code"] == "SESSION_NOT_FOUND"
        assert client.get("/api/v1/me", headers=bob.headers).status_code == 200

    def test_revoke_current_session_signs_out(self, client: TestClient) -> None:
        user = register(client)
        current = _sessions(client, user.headers)[0]["id"]
        assert client.delete(f"/api/v1/me/sessions/{current}", headers=user.headers).status_code == 204
        assert client.get("/api/v1/me", headers=user.headers).status_code == 401

    def test_revoke_others_keeps_this_device(self, client: TestClient) -> None:
        user = register(client)
        others = [login(client, user.phone, DEFAULT_PASSWORD) for _ in range(2)]
        response = client.post("/api/v1/me/sessions/revoke-others", headers=user.headers)
        assert response.json() == {"revoked": 2}
        assert client.get("/api/v1/me", headers=user.headers).status_code == 200
        for other in others:
            assert client.get("/api/v1/me", headers=other.headers).status_code == 401
        assert len(_sessions(client, user.headers)) == 1

    def test_name_this_device(self, client: TestClient) -> None:
        user = register(client)
        response = client.patch(
            "/api/v1/me/sessions/current", json={"device_label": "  Shop tablet "}, headers=user.headers
        )
        assert response.status_code == 200
        assert response.json()["device_label"] == "Shop tablet"
        assert response.json()["current"] is True
        for bad in ({"device_label": "   "}, {"device_label": "x" * 61}, {"device_label": "ok", "id": "x"}):
            assert (
                client.patch("/api/v1/me/sessions/current", json=bad, headers=user.headers).status_code == 422
            )

    def test_endpoints_require_authentication(self, client: TestClient) -> None:
        sid = uuid.uuid4()
        for method, url in (
            ("GET", "/api/v1/me/sessions"),
            ("DELETE", f"/api/v1/me/sessions/{sid}"),
            ("POST", "/api/v1/me/sessions/revoke-others"),
            ("PATCH", "/api/v1/me/sessions/current"),
        ):
            assert client.request(method, url, json={"device_label": "x"}).status_code == 401
