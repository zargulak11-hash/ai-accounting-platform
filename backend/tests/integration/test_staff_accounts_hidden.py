"""Directive §13 / D-04 Option A: with FINLEDIQ_STAFF_ACCOUNTS_ENABLED=false, seller sign-in grants nothing
and staff endpoints that create or re-enable seller access are unavailable. No rows are changed; switching
the setting back restores today's behaviour."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import SettingsEnv
from tests.factories import ApiUser, create_business, create_product, create_seller, register

pytestmark = pytest.mark.db


@pytest.fixture
def shop(client: TestClient) -> tuple[ApiUser, dict[str, Any], dict[str, Any], ApiUser]:
    owner = register(client)
    business = create_business(client, owner)
    create_product(client, owner, business["id"])
    member, seller = create_seller(client, owner, business["id"])
    return owner, business, member, seller


def test_existing_seller_loses_access_and_regains_it(
    shop: tuple[ApiUser, dict[str, Any], dict[str, Any], ApiUser],
    client: TestClient,
    settings_env: SettingsEnv,
) -> None:
    _owner, business, _member, seller = shop
    b = business["id"]
    assert client.get(f"/api/v1/businesses/{b}", headers=seller.headers).status_code == 200

    settings_env(staff_accounts_enabled="false")
    for url in (f"/api/v1/businesses/{b}", f"/api/v1/businesses/{b}/products"):
        response = client.get(url, headers=seller.headers)
        assert response.status_code == 404, url  # existence is not revealed either
    assert client.get("/api/v1/businesses", headers=seller.headers).json()["total"] == 0
    me = client.get("/api/v1/me", headers=seller.headers).json()
    assert me["businesses"] == []
    assert me["features"]["staff_accounts"] is False

    settings_env(staff_accounts_enabled="true")
    assert client.get(f"/api/v1/businesses/{b}/products", headers=seller.headers).status_code == 200


def test_owner_keeps_full_access_and_can_clean_up_sellers(
    shop: tuple[ApiUser, dict[str, Any], dict[str, Any], ApiUser],
    client: TestClient,
    settings_env: SettingsEnv,
) -> None:
    owner, business, member, _seller = shop
    base = f"/api/v1/businesses/{business['id']}/members"
    settings_env(staff_accounts_enabled="false")
    assert (
        client.get(f"/api/v1/businesses/{business['id']}/products", headers=owner.headers).status_code == 200
    )
    assert len(client.get(base, headers=owner.headers).json()["items"]) == 2  # owner + seller listed

    hidden = [
        client.post(
            base,
            json={"phone": "+992900000123", "full_name": "S S", "temporary_password": "T-pass-123"},
            headers=owner.headers,
        ),
        client.post(
            f"{base}/{member['id']}/reset-password",
            json={"temporary_password": "T-pass-123"},
            headers=owner.headers,
        ),
        client.patch(f"{base}/{member['id']}", json={"status": "active"}, headers=owner.headers),
    ]
    assert {(r.status_code, r.json()["error"]["code"]) for r in hidden} == {(404, "FEATURE_NOT_AVAILABLE")}

    deactivated = client.patch(
        f"{base}/{member['id']}", json={"status": "deactivated"}, headers=owner.headers
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["status"] == "deactivated"
