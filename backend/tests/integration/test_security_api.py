"""Security tests: authentication on every endpoint, tenant isolation, roles, mass assignment, leaks."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.business_service import BusinessService
from tests.factories import business_payload, create_business, create_seller, register

pytestmark = pytest.mark.db

B = "/api/v1/businesses/{id}"
M = "/api/v1/businesses/{id}/members/{mid}"

PROTECTED: list[tuple[str, str, dict[str, Any]]] = [
    ("GET", "/api/v1/me", {}),
    ("PATCH", "/api/v1/me", {"json": {"full_name": "X Y"}}),
    ("POST", "/api/v1/me/change-password", {"json": {"current_password": "a", "new_password": "b"}}),
    ("POST", "/api/v1/businesses", {"json": business_payload()}),
    ("GET", "/api/v1/businesses", {}),
    ("GET", B, {}),
    ("PATCH", B, {"json": {"city": "X City"}}),
    ("DELETE", B, {"params": {"confirm_name": "Dilshod Market"}}),
    ("POST", B + "/restore", {}),
    ("GET", B + "/settings", {}),
    ("PATCH", B + "/settings", {"json": {"language": "ru"}}),
    ("GET", B + "/members", {}),
    (
        "POST",
        B + "/members",
        {"json": {"phone": "+992900000009", "full_name": "S S", "temporary_password": "T-pass-123"}},
    ),
    ("PATCH", M, {"json": {"status": "deactivated"}}),
    ("POST", M + "/reset-password", {"json": {"temporary_password": "T-pass-123"}}),
]
BUSINESS_SCOPED = [p for p in PROTECTED if "{id}" in p[1]]
OWNER_ONLY_WRITES = [p for p in BUSINESS_SCOPED if p[0] != "GET" or "members" in p[1]]


def _url(path: str, business_id: str, member_id: str | None = None) -> str:
    return path.format(id=business_id, mid=member_id or uuid.uuid4())


@pytest.mark.parametrize(("method", "path", "kwargs"), PROTECTED)
@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer not-a-jwt"}, {"Authorization": "Basic dXNlcjpwYXNz"}],
    ids=["no-token", "garbage-token", "wrong-scheme"],
)
def test_every_protected_endpoint_requires_a_valid_token(
    client: TestClient, method: str, path: str, kwargs: dict[str, Any], headers: dict[str, str]
) -> None:
    response = client.request(method, _url(path, str(uuid.uuid4())), headers=headers, **kwargs)
    assert response.status_code == 401
    assert response.json()["error"]["code"] in {"NOT_AUTHENTICATED", "SESSION_ENDED"}
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize(("method", "path", "kwargs"), BUSINESS_SCOPED)
def test_cross_business_access_returns_404(
    client: TestClient, method: str, path: str, kwargs: dict[str, Any]
) -> None:
    victim = register(client)
    victim_business = create_business(client, victim, name="Victim Shop")
    victim_member, _ = create_seller(client, victim, victim_business["id"])
    attacker = register(client)
    create_business(client, attacker, name="Attacker Shop")
    response = client.request(
        method, _url(path, victim_business["id"], victim_member["id"]), headers=attacker.headers, **kwargs
    )
    assert response.status_code == 404
    assert "Victim Shop" not in response.text


@pytest.mark.parametrize(("method", "path", "kwargs"), OWNER_ONLY_WRITES)
def test_seller_is_forbidden_from_owner_actions(
    client: TestClient, method: str, path: str, kwargs: dict[str, Any]
) -> None:
    owner = register(client)
    business = create_business(client, owner)
    member, seller = create_seller(client, owner, business["id"])
    response = client.request(
        method, _url(path, business["id"], member["id"]), headers=seller.headers, **kwargs
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "PERMISSION_DENIED"


def test_list_never_shows_other_tenants(client: TestClient) -> None:
    create_business(client, register(client), name="Secret Holdings")
    me = register(client)
    create_business(client, me, name="My Shop")
    body = client.get("/api/v1/businesses", params={"status": "all"}, headers=me.headers).json()
    assert [b["name"] for b in body["items"]] == ["My Shop"]


@pytest.mark.parametrize(
    "payload",
    [
        {"status": "deactivated"},
        {"id": str(uuid.uuid4())},
        {"created_by": str(uuid.uuid4())},
        {"base_currency": "USD"},
    ],
)
def test_privileged_fields_cannot_be_patched(client: TestClient, payload: dict[str, Any]) -> None:
    owner = register(client)
    business = create_business(client, owner)
    response = client.patch(f"/api/v1/businesses/{business['id']}", json=payload, headers=owner.headers)
    assert response.status_code == 422
    assert (
        response.json()["error"]["details"][0]["message"]
        == "This field is not allowed or cannot be changed here."
    )
    assert client.get(f"/api/v1/businesses/{business['id']}", headers=owner.headers).json() == business


def test_invalid_uuid_in_path(client: TestClient) -> None:
    owner = register(client)
    response = client.get("/api/v1/businesses/not-a-uuid", headers=owner.headers)
    assert response.status_code == 422
    assert response.json()["error"]["details"] == [
        {"field": "business_id", "message": "Must be a valid identifier (UUID)."}
    ]


def test_internal_errors_do_not_leak(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    owner = register(client)

    def boom(*_args: object, **_kwargs: object) -> None:
        msg = "psycopg.errors.Whatever: SELECT secret FROM users password=hunter2"
        raise RuntimeError(msg)

    monkeypatch.setattr(BusinessService, "list_businesses", boom)
    response = client.get("/api/v1/businesses", headers=owner.headers)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "hunter2" not in response.text
    assert "SELECT" not in response.text
    assert response.json()["error"]["request_id"] == response.headers["X-Request-ID"]


def test_responses_never_contain_secrets(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    create_seller(client, owner, business["id"])
    for url in ("/api/v1/me", f"/api/v1/businesses/{business['id']}/members"):
        text = client.get(url, headers=owner.headers).text
        assert "argon2" not in text
        assert "password_hash" not in text
        assert "refresh_token_hash" not in text
