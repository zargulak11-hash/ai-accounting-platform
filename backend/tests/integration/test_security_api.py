"""Security tests: authentication on every endpoint, tenant isolation, roles, mass assignment, leaks."""

import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.business_service import BusinessService
from tests.factories import (
    business_payload,
    create_business,
    create_category,
    create_product,
    create_seller,
    register,
)

pytestmark = pytest.mark.db

B = "/api/v1/businesses/{id}"
M = "/api/v1/businesses/{id}/members/{mid}"
P = "/api/v1/businesses/{id}/products/{pid}"
C = "/api/v1/businesses/{id}/product-categories/{cid}"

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
    # Module 02 — Products & Barcodes
    ("GET", "/api/v1/product-units", {}),
    ("GET", B + "/product-categories", {}),
    ("POST", B + "/product-categories", {"json": {"name": "Snacks"}}),
    ("PATCH", C, {"json": {"name": "Snacks"}}),
    ("POST", C + "/deactivate", {}),
    ("POST", C + "/restore", {}),
    ("GET", B + "/products", {}),
    ("POST", B + "/products", {"json": {"name": "Fanta", "selling_price": "7"}}),
    ("GET", B + "/products/lookup", {"params": {"barcode": "4870000000001"}}),
    ("GET", P, {}),
    ("PATCH", P, {"json": {"selling_price": "8"}}),
    ("POST", P + "/deactivate", {}),
    ("POST", P + "/restore", {}),
    ("POST", P + "/barcodes", {"json": {"barcode": "4870000000002"}}),
    ("DELETE", P + "/barcodes/{bid}", {}),
]
BUSINESS_SCOPED = [p for p in PROTECTED if "{id}" in p[1]]
OWNER_ONLY_WRITES = [p for p in BUSINESS_SCOPED if p[0] != "GET" or "members" in p[1]]


@dataclass
class _Ids:
    member: str | None = None
    product: str | None = None
    category: str | None = None
    barcode: str | None = None


def _url(path: str, business_id: str, ids: _Ids | None = None) -> str:
    ids = ids or _Ids()
    return path.format(
        id=business_id,
        mid=ids.member or uuid.uuid4(),
        pid=ids.product or uuid.uuid4(),
        cid=ids.category or uuid.uuid4(),
        bid=ids.barcode or uuid.uuid4(),
    )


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
    category = create_category(client, victim, victim_business["id"], "Victim Category")
    product = create_product(
        client, victim, victim_business["id"], name="Victim Product", barcodes=["4870000000001"]
    )
    ids = _Ids(victim_member["id"], product["id"], category["id"], product["barcodes"][0]["id"])
    attacker = register(client)
    create_business(client, attacker, name="Attacker Shop")
    response = client.request(
        method, _url(path, victim_business["id"], ids), headers=attacker.headers, **kwargs
    )
    assert response.status_code == 404
    for secret in ("Victim Shop", "Victim Product", "Victim Category", "4870000000001"):
        assert secret not in response.text


@pytest.mark.parametrize(("method", "path", "kwargs"), OWNER_ONLY_WRITES)
def test_seller_is_forbidden_from_owner_actions(
    client: TestClient, method: str, path: str, kwargs: dict[str, Any]
) -> None:
    owner = register(client)
    business = create_business(client, owner)
    member, seller = create_seller(client, owner, business["id"])
    category = create_category(client, owner, business["id"])
    product = create_product(client, owner, business["id"], barcodes=["4870000000009"])
    ids = _Ids(member["id"], product["id"], category["id"], product["barcodes"][0]["id"])
    response = client.request(method, _url(path, business["id"], ids), headers=seller.headers, **kwargs)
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


def test_foreign_ids_through_own_business_url_are_not_found(client: TestClient) -> None:
    """A product/category/barcode id of business A used under business B's URL behaves like a random id."""
    victim = register(client)
    victim_biz = create_business(client, victim, name="Victim Shop")["id"]
    v_category = create_category(client, victim, victim_biz, "Victim Category")
    v_product = create_product(client, victim, victim_biz, name="Victim Product", barcodes=["4870000000001"])
    v_barcode = v_product["barcodes"][0]["id"]
    attacker = register(client)
    own_biz = create_business(client, attacker, name="Attacker Shop")["id"]
    own_product = create_product(client, attacker, own_biz, name="Own Product")
    own = f"/api/v1/businesses/{own_biz}"
    h = attacker.headers

    for method, path, body in (
        ("GET", f"{own}/products/{v_product['id']}", None),
        ("PATCH", f"{own}/products/{v_product['id']}", {"name": "Hijacked"}),
        ("POST", f"{own}/products/{v_product['id']}/deactivate", None),
        ("POST", f"{own}/products/{v_product['id']}/barcodes", {"barcode": "999"}),
        ("DELETE", f"{own}/products/{v_product['id']}/barcodes/{v_barcode}", None),
        ("DELETE", f"{own}/products/{own_product['id']}/barcodes/{v_barcode}", None),
        ("PATCH", f"{own}/product-categories/{v_category['id']}", {"name": "Hijacked"}),
        ("POST", f"{own}/product-categories/{v_category['id']}/deactivate", None),
    ):
        response = client.request(method, path, json=body, headers=h)
        assert response.status_code == 404, (method, path, response.text)
        assert "Victim" not in response.text

    lookup = client.get(f"{own}/products/lookup", params={"barcode": "4870000000001"}, headers=h)
    assert lookup.json()["error"]["code"] == "BARCODE_NOT_FOUND"
    assert client.get(f"{own}/products", params={"q": "4870000000001"}, headers=h).json()["total"] == 0
    assigned = client.patch(
        f"{own}/products/{own_product['id']}", json={"category_id": v_category["id"]}, headers=h
    )
    assert (assigned.status_code, assigned.json()["error"]["code"]) == (422, "CATEGORY_NOT_FOUND")
    assert "Victim" not in assigned.text
    # The victim's data is untouched.
    after = client.get(
        f"/api/v1/businesses/{victim_biz}/products/{v_product['id']}", headers=victim.headers
    ).json()
    assert (after["name"], after["status"], len(after["barcodes"])) == ("Victim Product", "active", 1)


def test_same_barcode_and_sku_in_two_businesses_stay_isolated(client: TestClient) -> None:
    shops = []
    for name in ("Shop One", "Shop Two"):
        owner = register(client)
        biz = create_business(client, owner, name=name)["id"]
        product = create_product(
            client, owner, biz, name=f"{name} cola", sku="COLA-05", barcodes=["5449000000996"]
        )
        shops.append((owner, biz, product))
    for owner, biz, product in shops:
        url = f"/api/v1/businesses/{biz}/products"
        found = client.get(f"{url}/lookup", params={"barcode": "5449000000996"}, headers=owner.headers).json()
        assert found["id"] == product["id"]
        listed = client.get(url, params={"q": "COLA"}, headers=owner.headers).json()
        assert [p["id"] for p in listed["items"]] == [product["id"]]
        everything = client.get(url, params={"status": "all"}, headers=owner.headers).json()
        assert everything["total"] == 1


@pytest.mark.parametrize(
    "payload",
    [
        {"business_id": str(uuid.uuid4())},
        {"id": str(uuid.uuid4())},
        {"created_by": str(uuid.uuid4())},
        {"sku_normalized": "X"},
        {"status": "deactivated"},
        {"barcodes": ["1"]},
        {"currency": "USD"},
        {"version": 0},
    ],
)
def test_privileged_product_fields_cannot_be_patched(client: TestClient, payload: dict[str, Any]) -> None:
    owner = register(client)
    biz = create_business(client, owner)["id"]
    product = create_product(client, owner, biz)
    url = f"/api/v1/businesses/{biz}/products/{product['id']}"
    response = client.patch(url, json=payload, headers=owner.headers)
    assert response.status_code == 422
    assert client.get(url, headers=owner.headers).json() == product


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
