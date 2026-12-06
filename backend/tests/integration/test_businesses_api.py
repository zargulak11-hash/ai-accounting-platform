"""HTTP tests: /businesses endpoints (create, read, list, update, settings, deactivate, restore)."""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import InMemoryAuditRecorder
from tests.factories import business_payload, create_business, create_product, create_seller, register

pytestmark = pytest.mark.db

BASE = "/api/v1/businesses"


class TestCreateAndRead:
    def test_create_with_defaults(self, client: TestClient, audit: InMemoryAuditRecorder) -> None:
        owner = register(client)
        response = client.post(BASE, json={"name": "Dilshod Market"}, headers=owner.headers)
        assert response.status_code == 201
        body = response.json()
        assert response.headers["Location"] == f"{BASE}/{body['id']}"
        assert (body["country_code"], body["base_currency"], body["timezone"]) == (
            "TJ",
            "TJS",
            "Asia/Dushanbe",
        )
        assert (body["status"], body["my_role"], body["version"]) == ("active", "owner", 1)
        assert "member:manage" in body["my_permissions"]
        for internal in ("tax_identification_number_normalized", "created_by", "deactivated_by"):
            assert internal not in body
        assert audit.actions()[-1] == "business.created"
        assert client.get(f"{BASE}/{body['id']}", headers=owner.headers).json() == body

    def test_validation_and_duplicates(self, client: TestClient) -> None:
        owner = register(client)
        invalid = client.post(
            BASE, json={"name": "", "email": "bad", "language": "uz"}, headers=owner.headers
        )
        assert invalid.status_code == 422
        details = {d["field"]: d["message"] for d in invalid.json()["error"]["details"]}
        assert details["name"] == "This field is required."
        assert details["email"].startswith("Enter a valid email address")
        assert "language" in details

        create_business(client, owner, tax_identification_number="510012345")
        duplicate = client.post(
            BASE,
            json=business_payload(tax_identification_number="510 012 345"),
            headers=register(client).headers,
        )
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "DUPLICATE_BUSINESS"
        assert duplicate.json()["error"]["details"][0]["field"] == "tax_identification_number"

    def test_malformed_json(self, client: TestClient) -> None:
        owner = register(client)
        response = client.post(
            BASE, content=b"{oops", headers={**owner.headers, "Content-Type": "application/json"}
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "MALFORMED_REQUEST"


class TestList:
    def test_pagination_search_sort_status(self, client: TestClient) -> None:
        owner = register(client)
        alpha = create_business(client, owner, name="Alpha Foods")
        create_business(client, owner, name="Beta Foods")
        create_business(client, owner, name="Gamma Steel")
        create_business(client, register(client), name="Not Mine Foods")
        client.delete(f"{BASE}/{alpha['id']}", params={"confirm_name": "Alpha Foods"}, headers=owner.headers)

        body = client.get(BASE, params={"q": "foods", "sort": "name"}, headers=owner.headers).json()
        assert body["total"] == 1
        assert [b["name"] for b in body["items"]] == ["Beta Foods"]
        assert set(body["items"][0]) == {
            "id",
            "name",
            "city",
            "logo_url",
            "base_currency",
            "status",
            "my_role",
            "created_at",
            "updated_at",
        }
        page1 = client.get(
            BASE, params={"status": "all", "sort": "-name", "page_size": 2}, headers=owner.headers
        ).json()
        page2 = client.get(
            BASE, params={"status": "all", "sort": "-name", "page_size": 2, "page": 2}, headers=owner.headers
        ).json()
        assert page1["total"] == 3
        assert [b["name"] for b in page1["items"] + page2["items"]] == [
            "Gamma Steel",
            "Beta Foods",
            "Alpha Foods",
        ]

    @pytest.mark.parametrize(
        "params",
        [{"page": 0}, {"page_size": 101}, {"status": "deleted"}, {"sort": "phone"}, {"q": "x" * 101}],
    )
    def test_invalid_query(self, client: TestClient, params: dict[str, object]) -> None:
        response = client.get(BASE, params=params, headers=register(client).headers)
        assert response.status_code == 422


class TestUpdateAndSettings:
    def test_partial_update_and_version_conflict(self, client: TestClient) -> None:
        owner = register(client)
        business = create_business(client, owner, phone="+992 37 221 00 00")
        url = f"{BASE}/{business['id']}"
        response = client.patch(
            url, json={"city": "Khujand", "phone": "", "version": 1}, headers=owner.headers
        )
        assert response.status_code == 200
        assert (response.json()["city"], response.json()["phone"], response.json()["version"]) == (
            "Khujand",
            None,
            2,
        )
        stale = client.patch(url, json={"city": "Kulob", "version": 1}, headers=owner.headers)
        assert stale.status_code == 409
        assert stale.json()["error"]["code"] == "VERSION_CONFLICT"

    def test_settings(self, client: TestClient) -> None:
        owner = register(client)
        business = create_business(client, owner)
        url = f"{BASE}/{business['id']}/settings"
        initial = client.get(url, headers=owner.headers).json()
        assert (initial["base_currency"], initial["language"], initial["date_format"]) == (
            "TJS",
            "tg",
            "DD.MM.YYYY",
        )
        updated = client.patch(
            url, json={"language": "ru", "base_currency": "usd", "version": 1}, headers=owner.headers
        )
        assert updated.status_code == 200
        assert (updated.json()["language"], updated.json()["base_currency"]) == ("ru", "USD")
        assert client.get(f"{BASE}/{business['id']}", headers=owner.headers).json()["base_currency"] == "USD"
        for bad in ({"timezone": "Nowhere/City"}, {"base_currency": None}, {"language": "fr"}):
            assert client.patch(url, json=bad, headers=owner.headers).status_code == 422

    def test_base_currency_locked_once_products_exist(self, client: TestClient) -> None:
        owner = register(client)
        business = create_business(client, owner)
        url = f"{BASE}/{business['id']}/settings"
        create_product(client, owner, business["id"])
        locked = client.patch(url, json={"base_currency": "USD"}, headers=owner.headers)
        assert locked.status_code == 409
        error = locked.json()["error"]
        assert error["code"] == "BASE_CURRENCY_LOCKED"
        assert error["details"] == [
            {
                "field": "base_currency",
                "message": "The base currency is locked because this business already has products.",
            }
        ]
        unchanged = client.get(url, headers=owner.headers).json()
        assert (unchanged["base_currency"], unchanged["version"]) == ("TJS", 1)
        same = client.patch(url, json={"base_currency": "TJS", "language": "ru"}, headers=owner.headers)
        assert same.status_code == 200
        assert same.json()["language"] == "ru"


class TestDeactivation:
    def test_lifecycle(self, client: TestClient, audit: InMemoryAuditRecorder) -> None:
        owner = register(client)
        business = create_business(client, owner)
        url = f"{BASE}/{business['id']}"
        assert client.delete(url, headers=owner.headers).status_code == 422  # confirm_name missing
        wrong = client.delete(url, params={"confirm_name": "Dilshod"}, headers=owner.headers)
        assert wrong.json()["error"]["code"] == "CONFIRMATION_MISMATCH"

        done = client.delete(url, params={"confirm_name": "dilshod market"}, headers=owner.headers)
        assert done.status_code == 204
        assert client.get(url, headers=owner.headers).json()["status"] == "deactivated"
        blocked = client.patch(url, json={"city": "X City"}, headers=owner.headers)
        assert blocked.json()["error"]["code"] == "BUSINESS_DEACTIVATED"
        assert (
            client.delete(url, params={"confirm_name": "Dilshod Market"}, headers=owner.headers).json()[
                "error"
            ]["code"]
            == "BUSINESS_ALREADY_DEACTIVATED"
        )

        restored = client.post(f"{url}/restore", headers=owner.headers)
        assert restored.status_code == 200
        assert restored.json()["status"] == "active"
        assert client.post(f"{url}/restore", headers=owner.headers).json()["error"]["code"] == (
            "BUSINESS_NOT_DEACTIVATED"
        )
        assert audit.actions()[-2:] == ["business.deactivated", "business.restored"]

    def test_seller_sees_business_but_cannot_change_it(self, client: TestClient) -> None:
        owner = register(client)
        business = create_business(client, owner)
        _, seller = create_seller(client, owner, business["id"])
        url = f"{BASE}/{business['id']}"
        seen = client.get(url, headers=seller.headers).json()
        assert (seen["my_role"], seen["my_permissions"]) == ("seller", ["business:read", "product:read"])
        assert client.get(f"{url}/settings", headers=seller.headers).status_code == 200
        assert client.patch(url, json={"city": "X City"}, headers=seller.headers).status_code == 403
        assert (
            client.patch(f"{url}/settings", json={"language": "ru"}, headers=seller.headers).status_code
            == 403
        )
        assert (
            client.delete(url, params={"confirm_name": "Dilshod Market"}, headers=seller.headers).status_code
            == 403
        )
        assert client.post(f"{url}/restore", headers=seller.headers).status_code == 403
