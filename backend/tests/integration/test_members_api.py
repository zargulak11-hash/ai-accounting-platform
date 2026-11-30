"""HTTP tests: staff management and the seller's first sign-in."""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import InMemoryAuditRecorder
from tests.factories import DEFAULT_PASSWORD, create_business, create_seller, login, random_phone, register

pytestmark = pytest.mark.db


def _members_url(business_id: str) -> str:
    return f"/api/v1/businesses/{business_id}/members"


def test_seller_onboarding_flow(client: TestClient, audit: InMemoryAuditRecorder) -> None:
    owner = register(client)
    business = create_business(client, owner)
    phone = random_phone()
    created = client.post(
        _members_url(business["id"]),
        json={"phone": phone, "full_name": "Seller One", "temporary_password": "Temp-pass-9"},
        headers=owner.headers,
    )
    assert created.status_code == 201
    member = created.json()
    assert created.headers["Location"] == f"{_members_url(business['id'])}/{member['id']}"
    assert (member["role"], member["status"], member["must_change_password"]) == ("seller", "active", True)
    assert "temporary_password" not in member

    seller = login(client, phone, "Temp-pass-9")
    me = client.get("/api/v1/me", headers=seller.headers)
    assert me.status_code == 200
    assert me.json()["must_change_password"] is True
    blocked = client.get("/api/v1/businesses", headers=seller.headers)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "PASSWORD_CHANGE_REQUIRED"

    changed = client.post(
        "/api/v1/me/change-password",
        json={"current_password": "Temp-pass-9", "new_password": DEFAULT_PASSWORD},
        headers=seller.headers,
    )
    assert changed.status_code == 204
    listed = client.get("/api/v1/businesses", headers=seller.headers).json()
    assert [(b["id"], b["my_role"]) for b in listed["items"]] == [(business["id"], "seller")]
    assert "business_member.created" in audit.actions()


def test_list_members(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    create_seller(client, owner, business["id"])
    body = client.get(_members_url(business["id"]), headers=owner.headers).json()
    assert body["total"] == 2
    assert [m["role"] for m in body["items"]] == ["owner", "seller"]
    assert body["items"][0]["phone"] == owner.phone


def test_create_seller_errors(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    url = _members_url(business["id"])
    existing = client.post(
        url,
        json={"phone": owner.phone, "full_name": "Me Again", "temporary_password": "Temp-pass-9"},
        headers=owner.headers,
    )
    assert existing.status_code == 409
    assert existing.json()["error"]["code"] == "PHONE_ALREADY_REGISTERED"
    weak = client.post(
        url,
        json={"phone": random_phone(), "full_name": "Seller Two", "temporary_password": "12345"},
        headers=owner.headers,
    )
    assert weak.status_code == 422
    assert weak.json()["error"]["details"][0]["field"] == "temporary_password"
    role = client.post(
        url,
        json={
            "phone": random_phone(),
            "full_name": "Seller Two",
            "temporary_password": "Temp-pass-9",
            "role": "owner",
        },
        headers=owner.headers,
    )
    assert role.status_code == 422


def test_deactivate_seller_removes_access_immediately(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    member, seller = create_seller(client, owner, business["id"])
    url = f"{_members_url(business['id'])}/{member['id']}"

    response = client.patch(url, json={"status": "deactivated"}, headers=owner.headers)
    assert response.status_code == 200
    assert response.json()["status"] == "deactivated"
    # The seller worked only here, so their sessions were ended.
    assert client.get("/api/v1/me", headers=seller.headers).status_code == 401
    again = login(client, seller.phone, seller.password)
    assert client.get(f"/api/v1/businesses/{business['id']}", headers=again.headers).status_code == 404
    assert client.get("/api/v1/me", headers=again.headers).json()["businesses"][0]["status"] == "deactivated"

    assert client.patch(url, json={"status": "active"}, headers=owner.headers).json()["status"] == "active"
    assert client.get(f"/api/v1/businesses/{business['id']}", headers=again.headers).status_code == 200


def test_owner_membership_cannot_be_changed(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    owner_member = client.get(_members_url(business["id"]), headers=owner.headers).json()["items"][0]
    response = client.patch(
        f"{_members_url(business['id'])}/{owner_member['id']}",
        json={"status": "deactivated"},
        headers=owner.headers,
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "OWNER_MEMBER_IMMUTABLE"


def test_reset_seller_password(client: TestClient) -> None:
    owner = register(client)
    business = create_business(client, owner)
    member, seller = create_seller(client, owner, business["id"])
    response = client.post(
        f"{_members_url(business['id'])}/{member['id']}/reset-password",
        json={"temporary_password": "New-temp-77"},
        headers=owner.headers,
    )
    assert response.status_code == 200
    assert response.json()["must_change_password"] is True
    assert client.get("/api/v1/me", headers=seller.headers).status_code == 401
    relogin = login(client, seller.phone, "New-temp-77")
    assert client.get("/api/v1/businesses", headers=relogin.headers).json()["error"]["code"] == (
        "PASSWORD_CHANGE_REQUIRED"
    )


def test_member_from_other_business_is_not_found(client: TestClient) -> None:
    owner_a, owner_b = register(client), register(client)
    business_a = create_business(client, owner_a)
    business_b = create_business(client, owner_b, name="Second Shop")
    member_b, _ = create_seller(client, owner_b, business_b["id"])
    response = client.patch(
        f"{_members_url(business_a['id'])}/{member_b['id']}",
        json={"status": "deactivated"},
        headers=owner_a.headers,
    )
    assert response.status_code == 404
