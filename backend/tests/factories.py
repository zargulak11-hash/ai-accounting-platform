"""Test data helpers. API helpers go through the real endpoints (real tokens, real hashing)."""

import random
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.passwords import hash_password
from app.core.security import Principal
from app.models.user import User

DEFAULT_PASSWORD = "Strong-pass-1"


def random_phone() -> str:
    return "+99290" + "".join(random.choices("0123456789", k=7))  # noqa: S311 - not security relevant


@dataclass
class ApiUser:
    id: str
    phone: str
    password: str
    access_token: str
    refresh_token: str

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.access_token}"}


def _api_user(body: dict[str, Any], phone: str, password: str) -> ApiUser:
    return ApiUser(
        id=body["user"]["id"],
        phone=phone,
        password=password,
        access_token=body["tokens"]["access_token"],
        refresh_token=body["tokens"]["refresh_token"],
    )


def register(client: TestClient, *, phone: str | None = None, password: str = DEFAULT_PASSWORD) -> ApiUser:
    phone = phone or random_phone()
    response = client.post(
        "/api/v1/auth/register", json={"phone": phone, "password": password, "full_name": "Test Owner"}
    )
    assert response.status_code == 201, response.text
    return _api_user(response.json(), phone, password)


def login(client: TestClient, phone: str, password: str) -> ApiUser:
    response = client.post("/api/v1/auth/login", json={"phone": phone, "password": password})
    assert response.status_code == 200, response.text
    return _api_user(response.json(), phone, password)


def business_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"name": "Dilshod Market", "city": "Dushanbe"}
    payload.update(overrides)
    return {k: v for k, v in payload.items() if v is not None}


def create_business(client: TestClient, owner: ApiUser, **overrides: Any) -> dict[str, Any]:
    response = client.post("/api/v1/businesses", json=business_payload(**overrides), headers=owner.headers)
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def create_seller(
    client: TestClient, owner: ApiUser, business_id: str, *, activate: bool = True
) -> tuple[dict[str, Any], ApiUser]:
    """Owner creates a seller; if ``activate``, the seller signs in and replaces the temporary password."""
    phone, temporary = random_phone(), "Temp-pass-9"
    response = client.post(
        f"/api/v1/businesses/{business_id}/members",
        json={"phone": phone, "full_name": "Test Seller", "temporary_password": temporary},
        headers=owner.headers,
    )
    assert response.status_code == 201, response.text
    seller = login(client, phone, temporary)
    if activate:
        changed = client.post(
            "/api/v1/me/change-password",
            json={"current_password": temporary, "new_password": DEFAULT_PASSWORD},
            headers=seller.headers,
        )
        assert changed.status_code == 204, changed.text
        seller.password = DEFAULT_PASSWORD
    return response.json(), seller


def product_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"name": "Coca-Cola 0.5 L", "selling_price": "7.00"}
    payload.update(overrides)
    return {k: v for k, v in payload.items() if v is not None}


def create_product(client: TestClient, owner: ApiUser, business_id: str, **overrides: Any) -> dict[str, Any]:
    response = client.post(
        f"/api/v1/businesses/{business_id}/products", json=product_payload(**overrides), headers=owner.headers
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def create_category(
    client: TestClient, owner: ApiUser, business_id: str, name: str = "Drinks"
) -> dict[str, Any]:
    response = client.post(
        f"/api/v1/businesses/{business_id}/product-categories", json={"name": name}, headers=owner.headers
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


# ----------------------------------------------------------------------------- service-level helpers


@lru_cache
def _cached_hash() -> str:
    return hash_password(DEFAULT_PASSWORD)


def make_user(session: Session, **overrides: Any) -> User:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "phone": random_phone(),
        "full_name": "Service Test User",
        "preferred_language": "tg",
        "password_hash": _cached_hash(),
    }
    values.update(overrides)
    user = User(**values)
    session.add(user)
    session.flush()
    return user


def principal_for(user: User) -> Principal:
    return Principal(user_id=user.id, session_id=uuid.uuid4())
