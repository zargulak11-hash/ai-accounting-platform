"""HTTP tests: products, barcodes, lookup and units (Module 02)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import InMemoryAuditRecorder
from tests.factories import (
    ApiUser,
    create_business,
    create_category,
    create_product,
    create_seller,
    register,
)

pytestmark = pytest.mark.db


def _base(business_id: str) -> str:
    return f"/api/v1/businesses/{business_id}/products"


def _shop(client: TestClient) -> tuple[ApiUser, str]:
    owner = register(client)
    return owner, create_business(client, owner)["id"]


def _string_values(value: Any) -> list[str]:
    if isinstance(value, dict):
        return [s for v in value.values() for s in _string_values(v)]
    if isinstance(value, list):
        return [s for v in value for s in _string_values(v)]
    return [value] if isinstance(value, str) else []


def _names(response: Any) -> list[str]:
    assert response.status_code == 200, response.text
    return [item["name"] for item in response.json()["items"]]


class TestUnits:
    def test_unit_list(self, client: TestClient) -> None:
        owner = register(client)
        body = client.get("/api/v1/product-units", headers=owner.headers).json()
        assert [u["code"] for u in body["items"]] == ["pcs", "pack", "box", "kg", "g", "l", "ml", "m"]
        assert body["items"][0] == {
            "code": "pcs",
            "fractional": False,
            "quantity_decimals": 0,
            "labels": {"tg": "дона", "ru": "шт", "en": "pcs"},
        }
        kg = body["items"][3]
        assert (kg["fractional"], kg["quantity_decimals"]) == (True, 3)


class TestCreateAndRead:
    def test_create_full_product(self, client: TestClient, audit: InMemoryAuditRecorder) -> None:
        owner, biz = _shop(client)
        category = create_category(client, owner, biz)
        response = client.post(
            _base(biz),
            json={
                "name": "Coca-Cola 0.5 L",
                "description": "Glass bottle",
                "sku": "COLA-05",
                "unit": "pcs",
                "category_id": category["id"],
                "purchase_price": "5.2",
                "selling_price": "7",
                "barcodes": ["5449000000996"],
            },
            headers=owner.headers,
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert response.headers["Location"] == f"{_base(biz)}/{body['id']}"
        assert body["category"] == {"id": category["id"], "name": "Drinks"}
        assert (body["purchase_price"], body["selling_price"], body["currency"]) == ("5.20", "7.00", "TJS")
        assert [b["barcode"] for b in body["barcodes"]] == ["5449000000996"]
        assert (body["status"], body["version"], body["deactivated_at"]) == ("active", 1, None)
        assert set(body) == {
            "id",
            "name",
            "description",
            "sku",
            "unit",
            "category",
            "purchase_price",
            "selling_price",
            "currency",
            "barcodes",
            "status",
            "deactivated_at",
            "version",
            "created_at",
            "updated_at",
        }
        assert audit.actions()[-1] == "product.created"
        assert client.get(response.headers["Location"], headers=owner.headers).json() == body

    def test_minimal_product_and_money_formatting(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        body = create_product(client, owner, biz, name="Bread", selling_price="0")
        assert (body["unit"], body["selling_price"], body["purchase_price"], body["barcodes"]) == (
            "pcs",
            "0.00",
            None,
            [],
        )
        precise = create_product(client, owner, biz, name="Saffron", unit="g", purchase_price="0.1250")
        assert precise["purchase_price"] == "0.125"

    @pytest.mark.parametrize(
        ("payload", "field"),
        [
            ({"name": "Cola", "selling_price": 7}, "selling_price"),
            ({"name": "Cola", "selling_price": 7.5}, "selling_price"),
            ({"name": "Cola", "selling_price": "7", "purchase_price": 5.2}, "purchase_price"),
            ({"name": "Cola", "selling_price": "-1"}, "selling_price"),
            ({"name": "Cola", "selling_price": "1.234"}, "selling_price"),
            ({"name": "Cola", "selling_price": "1", "purchase_price": "1.23456"}, "purchase_price"),
            ({"name": "Cola", "selling_price": "1e3"}, "selling_price"),
            ({"name": "Cola", "selling_price": "NaN"}, "selling_price"),
            ({"name": "Cola"}, "selling_price"),
            ({"selling_price": "7"}, "name"),
            ({"name": "Cola", "selling_price": "7", "unit": "kilogram"}, "unit"),
            ({"name": "Cola", "selling_price": "7", "barcodes": ["1", "1"]}, "barcodes"),
            ({"name": "Cola", "selling_price": "7", "barcodes": ["12 34"]}, "barcodes.0"),
            ({"name": "Cola", "selling_price": "7", "sku": "CO LA"}, "sku"),
            ({"name": "Cola", "selling_price": "7", "status": "deactivated"}, "status"),
            ({"name": "Cola", "selling_price": "7", "business_id": "x"}, "business_id"),
        ],
    )
    def test_validation_errors(self, client: TestClient, payload: dict[str, Any], field: str) -> None:
        owner, biz = _shop(client)
        response = client.post(_base(biz), json=payload, headers=owner.headers)
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == "VALIDATION_ERROR"
        assert field in [d["field"] for d in error["details"]]

    def test_json_number_price_message(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        response = client.post(_base(biz), json={"name": "Cola", "selling_price": 7.5}, headers=owner.headers)
        assert response.json()["error"]["details"] == [
            {"field": "selling_price", "message": 'Send the amount as a decimal string, for example "12.50".'}
        ]

    def test_duplicates_and_categories(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        create_product(client, owner, biz, sku="COLA-05", barcodes=["5449000000996"])
        dup_barcode = client.post(
            _base(biz),
            json={"name": "Fanta", "selling_price": "7", "barcodes": ["5449000000996"]},
            headers=owner.headers,
        )
        assert dup_barcode.status_code == 409
        assert dup_barcode.json()["error"]["code"] == "DUPLICATE_BARCODE"
        assert dup_barcode.json()["error"]["message"] == (
            'Barcode 5449000000996 is already used by the product "Coca-Cola 0.5 L".'
        )
        dup_sku = client.post(
            _base(biz), json={"name": "Fanta", "selling_price": "7", "sku": "cola-05"}, headers=owner.headers
        )
        assert (dup_sku.status_code, dup_sku.json()["error"]["code"]) == (409, "DUPLICATE_SKU")
        assert create_product(client, owner, biz)["name"] == "Coca-Cola 0.5 L"  # names may repeat

        unknown = client.post(
            _base(biz),
            json={
                "name": "Fanta",
                "selling_price": "7",
                "category_id": "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d",
            },
            headers=owner.headers,
        )
        assert (unknown.status_code, unknown.json()["error"]["code"]) == (422, "CATEGORY_NOT_FOUND")
        category = create_category(client, owner, biz)
        client.post(
            f"/api/v1/businesses/{biz}/product-categories/{category['id']}/deactivate", headers=owner.headers
        )
        inactive = client.post(
            _base(biz),
            json={"name": "Fanta", "selling_price": "7", "category_id": category["id"]},
            headers=owner.headers,
        )
        assert (inactive.status_code, inactive.json()["error"]["code"]) == (422, "CATEGORY_DEACTIVATED")


class TestListAndLookup:
    def test_list_search_filters_sort_paging(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        drinks = create_category(client, owner, biz)
        create_product(
            client, owner, biz, name="Cola", sku="DR-1", category_id=drinks["id"], barcodes=["100"]
        )
        create_product(client, owner, biz, name="Bread", selling_price="3")
        juice = create_product(client, owner, biz, name="Apple juice", sku="dr-2", selling_price="12.5")
        client.post(f"{_base(biz)}/{juice['id']}/deactivate", headers=owner.headers)
        url, h = _base(biz), owner.headers

        assert _names(client.get(url, headers=h)) == ["Bread", "Cola"]
        assert _names(client.get(url, params={"status": "all"}, headers=h)) == [
            "Apple juice",
            "Bread",
            "Cola",
        ]
        assert _names(client.get(url, params={"status": "deactivated"}, headers=h)) == ["Apple juice"]
        assert _names(client.get(url, params={"q": "co"}, headers=h)) == ["Cola"]
        assert _names(client.get(url, params={"q": "dr-", "status": "all"}, headers=h)) == [
            "Apple juice",
            "Cola",
        ]
        assert _names(client.get(url, params={"q": "100"}, headers=h)) == ["Cola"]
        assert _names(client.get(url, params={"category_id": drinks["id"]}, headers=h)) == ["Cola"]
        assert _names(client.get(url, params={"category_id": "none"}, headers=h)) == ["Bread"]
        assert _names(client.get(url, params={"has_barcode": "false"}, headers=h)) == ["Bread"]
        assert _names(client.get(url, params={"sort": "-selling_price", "status": "all"}, headers=h)) == [
            "Apple juice",
            "Cola",
            "Bread",
        ]
        paged = client.get(url, params={"page": 2, "page_size": 1}, headers=h).json()
        assert (paged["total"], paged["page"], paged["page_size"], [p["name"] for p in paged["items"]]) == (
            2,
            2,
            1,
            ["Cola"],
        )

    @pytest.mark.parametrize(
        "params",
        [
            {"page": 0},
            {"page_size": 101},
            {"status": "gone"},
            {"sort": "price"},
            {"category_id": "drinks"},
            {"q": "x" * 101},
        ],
    )
    def test_invalid_query(self, client: TestClient, params: dict[str, Any]) -> None:
        owner, biz = _shop(client)
        response = client.get(_base(biz), params=params, headers=owner.headers)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_lookup(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        product = create_product(client, owner, biz, barcodes=["5449000000996", "A/B?1%"])
        url = f"{_base(biz)}/lookup"
        assert (
            client.get(url, params={"barcode": "5449000000996"}, headers=owner.headers).json()["id"]
            == product["id"]
        )
        assert (
            client.get(url, params={"barcode": "A/B?1%"}, headers=owner.headers).json()["id"] == product["id"]
        )
        client.post(f"{_base(biz)}/{product['id']}/deactivate", headers=owner.headers)
        deactivated = client.get(url, params={"barcode": " 5449000000996 "}, headers=owner.headers)
        assert (deactivated.status_code, deactivated.json()["status"]) == (200, "deactivated")
        unknown = client.get(url, params={"barcode": "0000"}, headers=owner.headers)
        assert (unknown.status_code, unknown.json()["error"]["code"]) == (404, "BARCODE_NOT_FOUND")
        invalid = client.get(url, params={"barcode": "12 34"}, headers=owner.headers)
        assert invalid.status_code == 422
        assert invalid.json()["error"]["details"][0]["field"] == "barcode"
        assert client.get(url, headers=owner.headers).status_code == 422  # barcode missing


class TestUpdateAndLifecycle:
    def test_update_clear_and_version(self, client: TestClient, audit: InMemoryAuditRecorder) -> None:
        owner, biz = _shop(client)
        category = create_category(client, owner, biz)
        product = create_product(
            client, owner, biz, sku="S-1", description="d", category_id=category["id"], purchase_price="5"
        )
        url = f"{_base(biz)}/{product['id']}"
        updated = client.patch(
            url, json={"selling_price": "7.5", "unit": "kg", "version": 1}, headers=owner.headers
        )
        assert updated.status_code == 200, updated.text
        assert (updated.json()["selling_price"], updated.json()["unit"], updated.json()["version"]) == (
            "7.50",
            "kg",
            2,
        )
        assert audit.actions()[-1] == "product.updated"

        cleared = client.patch(
            url,
            json={"description": "", "sku": None, "category_id": None, "purchase_price": None},
            headers=owner.headers,
        ).json()
        assert (cleared["description"], cleared["sku"], cleared["category"], cleared["purchase_price"]) == (
            None,
            None,
            None,
            None,
        )
        stale = client.patch(url, json={"name": "Stale", "version": 1}, headers=owner.headers)
        assert (stale.status_code, stale.json()["error"]["code"]) == (409, "VERSION_CONFLICT")
        invalid: list[dict[str, Any]] = [
            {"name": None},
            {"unit": None},
            {"selling_price": None},
            {"barcodes": []},
            {"status": "active"},
        ]
        for bad in invalid:
            assert client.patch(url, json=bad, headers=owner.headers).status_code == 422

    def test_deactivate_restore(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        product = create_product(client, owner, biz)
        url = f"{_base(biz)}/{product['id']}"
        assert (
            client.post(f"{url}/restore", headers=owner.headers).json()["error"]["code"]
            == "PRODUCT_NOT_DEACTIVATED"
        )
        done = client.post(f"{url}/deactivate", headers=owner.headers)
        assert (done.status_code, done.json()["status"]) == (200, "deactivated")
        assert done.json()["deactivated_at"] is not None
        again = client.post(f"{url}/deactivate", headers=owner.headers)
        assert again.json()["error"]["code"] == "PRODUCT_ALREADY_DEACTIVATED"
        edited = client.patch(url, json={"name": "Edited while inactive"}, headers=owner.headers)
        assert edited.status_code == 200
        restored = client.post(f"{url}/restore", headers=owner.headers).json()
        assert (restored["status"], restored["deactivated_at"]) == ("active", None)

    def test_barcodes_add_remove_reuse(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        first = create_product(client, owner, biz, barcodes=["111"])
        second = create_product(client, owner, biz, name="Fanta")
        add_url = f"{_base(biz)}/{second['id']}/barcodes"
        taken = client.post(add_url, json={"barcode": "111"}, headers=owner.headers)
        assert (taken.status_code, taken.json()["error"]["code"]) == (409, "DUPLICATE_BARCODE")
        assert taken.json()["error"]["details"][0]["field"] == "barcode"

        # Reuse = remove from the old product, then add to the new one (no move endpoint).
        removed = client.delete(
            f"{_base(biz)}/{first['id']}/barcodes/{first['barcodes'][0]['id']}", headers=owner.headers
        )
        assert (removed.status_code, removed.json()["barcodes"]) == (200, [])
        added = client.post(add_url, json={"barcode": "111"}, headers=owner.headers)
        assert added.status_code == 201
        assert added.headers["Location"] == f"{_base(biz)}/{second['id']}"
        assert [b["barcode"] for b in added.json()["barcodes"]] == ["111"]
        missing = client.delete(
            f"{_base(biz)}/{first['id']}/barcodes/{added.json()['barcodes'][0]['id']}", headers=owner.headers
        )
        assert missing.status_code == 404  # barcode belongs to another product

    def test_barcode_limit(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        product = create_product(client, owner, biz, barcodes=[f"C{i}" for i in range(10)])
        response = client.post(
            f"{_base(biz)}/{product['id']}/barcodes", json={"barcode": "C10"}, headers=owner.headers
        )
        assert (response.status_code, response.json()["error"]["code"]) == (422, "TOO_MANY_BARCODES")

    def test_writes_blocked_on_deactivated_business(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        product = create_product(client, owner, biz)
        client.delete(
            f"/api/v1/businesses/{biz}", params={"confirm_name": "Dilshod Market"}, headers=owner.headers
        )
        for method, path, body in (
            ("POST", _base(biz), {"name": "New", "selling_price": "1"}),
            ("PATCH", f"{_base(biz)}/{product['id']}", {"name": "New"}),
            ("POST", f"{_base(biz)}/{product['id']}/deactivate", None),
            ("POST", f"{_base(biz)}/{product['id']}/barcodes", {"barcode": "1"}),
        ):
            response = client.request(method, path, json=body, headers=owner.headers)
            assert (response.status_code, response.json()["error"]["code"]) == (409, "BUSINESS_DEACTIVATED")
        assert client.get(f"{_base(biz)}/{product['id']}", headers=owner.headers).status_code == 200


class TestSellerView:
    def test_seller_reads_catalog_without_purchase_price(self, client: TestClient) -> None:
        owner, biz = _shop(client)
        product = create_product(client, owner, biz, purchase_price="5.20", barcodes=["777"])
        _, seller = create_seller(client, owner, biz)
        url = _base(biz)
        responses = [
            client.get(f"{url}/{product['id']}", headers=seller.headers).json(),
            client.get(f"{url}/lookup", params={"barcode": "777"}, headers=seller.headers).json(),
            client.get(url, headers=seller.headers).json()["items"][0],
            client.get(url, params={"q": "777"}, headers=seller.headers).json()["items"][0],
        ]
        for body in responses:
            assert body["id"] == product["id"]
            assert body["purchase_price"] is None
            assert body["selling_price"] == "7.00"
        for body in responses:  # the cost value appears nowhere in the seller's responses
            assert not {"5.20", "5.2", "5.2000"} & set(_string_values(body))
        owner_view = client.get(f"{url}/{product['id']}", headers=owner.headers).json()
        assert owner_view["purchase_price"] == "5.20"
        categories = client.get(f"/api/v1/businesses/{biz}/product-categories", headers=seller.headers)
        assert categories.status_code == 200
