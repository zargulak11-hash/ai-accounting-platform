"""HTTP tests: product categories (Module 02)."""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import InMemoryAuditRecorder
from tests.factories import create_business, create_category, create_product, create_seller, register

pytestmark = pytest.mark.db


def _base(business_id: str) -> str:
    return f"/api/v1/businesses/{business_id}/product-categories"


def test_create_list_rename(client: TestClient, audit: InMemoryAuditRecorder) -> None:
    owner = register(client)
    biz = create_business(client, owner)["id"]
    response = client.post(_base(biz), json={"name": "  Soft   drinks "}, headers=owner.headers)
    assert response.status_code == 201
    body = response.json()
    # No single-category GET exists, so no Location header points at one (F-02).
    assert "Location" not in response.headers
    assert (body["name"], body["status"], body["product_count"], body["version"]) == (
        "Soft drinks",
        "active",
        0,
        1,
    )
    assert set(body) == {
        "id",
        "name",
        "status",
        "product_count",
        "deactivated_at",
        "version",
        "created_at",
        "updated_at",
    }

    duplicate = client.post(_base(biz), json={"name": "SOFT DRINKS"}, headers=owner.headers)
    assert (duplicate.status_code, duplicate.json()["error"]["code"]) == (409, "DUPLICATE_CATEGORY")
    assert duplicate.json()["error"]["details"][0]["field"] == "name"

    create_category(client, owner, biz, "Bakery")
    create_product(client, owner, biz, category_id=body["id"])
    listed = client.get(_base(biz), headers=owner.headers).json()
    assert [(c["name"], c["product_count"]) for c in listed["items"]] == [("Bakery", 0), ("Soft drinks", 1)]
    assert listed["total"] == 2

    renamed = client.patch(
        f"{_base(biz)}/{body['id']}", json={"name": "Drinks", "version": 1}, headers=owner.headers
    )
    assert (renamed.status_code, renamed.json()["name"], renamed.json()["version"]) == (200, "Drinks", 2)
    stale = client.patch(
        f"{_base(biz)}/{body['id']}", json={"name": "Juices", "version": 1}, headers=owner.headers
    )
    assert stale.json()["error"]["code"] == "VERSION_CONFLICT"
    clash = client.patch(f"{_base(biz)}/{body['id']}", json={"name": "bakery"}, headers=owner.headers)
    assert clash.json()["error"]["code"] == "DUPLICATE_CATEGORY"
    assert audit.actions()[-1] == "product_category.updated"


def test_deactivate_restore_and_status_filter(client: TestClient) -> None:
    owner = register(client)
    biz = create_business(client, owner)["id"]
    category = create_category(client, owner, biz)
    product = create_product(client, owner, biz, category_id=category["id"])
    url = f"{_base(biz)}/{category['id']}"
    assert (
        client.post(f"{url}/restore", headers=owner.headers).json()["error"]["code"]
        == "CATEGORY_NOT_DEACTIVATED"
    )
    done = client.post(f"{url}/deactivate", headers=owner.headers).json()
    assert (done["status"], done["deactivated_at"] is not None, done["product_count"]) == (
        "deactivated",
        True,
        1,
    )
    again = client.post(f"{url}/deactivate", headers=owner.headers).json()
    assert again["error"]["code"] == "CATEGORY_ALREADY_DEACTIVATED"
    assert client.get(_base(biz), headers=owner.headers).json()["items"] == []
    assert (
        len(client.get(_base(biz), params={"status": "deactivated"}, headers=owner.headers).json()["items"])
        == 1
    )
    # The product keeps its (now deactivated) category.
    kept = client.get(f"/api/v1/businesses/{biz}/products/{product['id']}", headers=owner.headers).json()
    assert kept["category"] == {"id": category["id"], "name": "Drinks"}
    restored = client.post(f"{url}/restore", headers=owner.headers).json()
    assert (restored["status"], restored["deactivated_at"]) == ("active", None)


def test_validation(client: TestClient) -> None:
    owner = register(client)
    biz = create_business(client, owner)["id"]
    for bad in ({}, {"name": "x"}, {"name": "x" * 101}, {"name": "Ok name", "status": "active"}):
        response = client.post(_base(biz), json=bad, headers=owner.headers)
        assert response.status_code == 422
    assert client.get(_base(biz), params={"status": "gone"}, headers=owner.headers).status_code == 422
    unknown = client.patch(
        f"{_base(biz)}/0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d", json={"name": "New"}, headers=owner.headers
    )
    assert unknown.status_code == 404


def test_names_too_long_after_case_folding_are_rejected(client: TestClient) -> None:
    """F-01: "ß" folds to "ss", so 100 of them need 200 characters in name_normalized (VARCHAR(100))."""
    owner = register(client)
    biz = create_business(client, owner)["id"]
    expected_detail = {
        "field": "name",
        "message": 'The category name is too long (maximum 100 characters; some letters, such as "ß", '
        "count as two).",
    }
    created = client.post(_base(biz), json={"name": "ß" * 100}, headers=owner.headers)
    assert created.status_code == 422, created.text
    assert created.json()["error"]["code"] == "VALIDATION_ERROR"
    assert created.json()["error"]["details"] == [expected_detail]

    category = create_category(client, owner, biz, "Straße")  # a short name with "ß" is still fine
    url = f"{_base(biz)}/{category['id']}"
    renamed = client.patch(url, json={"name": "a" * 99 + "ß", "version": 1}, headers=owner.headers)
    assert renamed.status_code == 422, renamed.text
    assert renamed.json()["error"]["details"] == [expected_detail]

    # The boundary still works end to end: exactly 100 characters once normalized.
    fits = client.patch(url, json={"name": "ß" * 50, "version": 1}, headers=owner.headers)
    assert (fits.status_code, fits.json()["name"], fits.json()["version"]) == (200, "ß" * 50, 2)
    listed = client.get(_base(biz), headers=owner.headers).json()
    assert [c["name"] for c in listed["items"]] == ["ß" * 50]


def test_seller_can_list_but_not_manage(client: TestClient) -> None:
    owner = register(client)
    biz = create_business(client, owner)["id"]
    category = create_category(client, owner, biz)
    _, seller = create_seller(client, owner, biz)
    assert client.get(_base(biz), headers=seller.headers).json()["total"] == 1
    for method, path, body in (
        ("POST", _base(biz), {"name": "Snacks"}),
        ("PATCH", f"{_base(biz)}/{category['id']}", {"name": "Snacks"}),
        ("POST", f"{_base(biz)}/{category['id']}/deactivate", None),
        ("POST", f"{_base(biz)}/{category['id']}/restore", None),
    ):
        response = client.request(method, path, json=body, headers=seller.headers)
        assert (response.status_code, response.json()["error"]["code"]) == (403, "PERMISSION_DENIED")
