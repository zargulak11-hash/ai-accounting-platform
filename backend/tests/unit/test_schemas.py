"""Request schema validation and normalization (no database)."""

from typing import Any

import pytest
from pydantic import ValidationError

from app.schemas.auth import LoginRequest, RegisterRequest, UpdateMeRequest
from app.schemas.business import BusinessCreate, BusinessSettingsUpdate, BusinessUpdate, DateFormat
from app.schemas.fields import SupportedLanguage
from app.schemas.member import MemberStatusUpdate, SellerCreate


def _fields(exc: ValidationError) -> set[str]:
    return {".".join(map(str, e["loc"])) for e in exc.errors()}


class TestBusinessCreate:
    def test_only_name_is_required_and_mini_defaults_apply(self) -> None:
        business = BusinessCreate(name="Dilshod Market")
        assert business.country_code == "TJ"
        assert business.base_currency == "TJS"
        assert business.timezone == "Asia/Dushanbe"
        assert business.language is SupportedLanguage.TG
        assert business.date_format is DateFormat.DAY_MONTH_YEAR_DOT

    def test_normalization(self) -> None:
        business = BusinessCreate(
            name="  Dilshod   Market ",
            country_code="tj",
            base_currency="usd",
            email="Shop@Example.TJ",
            website="example.tj",
            phone="  ",
        )
        assert business.name == "Dilshod Market"
        assert (business.country_code, business.base_currency) == ("TJ", "USD")
        assert business.email == "shop@example.tj"
        assert business.website == "https://example.tj/"
        assert business.phone is None

    @pytest.mark.parametrize(
        ("field", "value"),
        [
            ("name", "A"),
            ("name", "x" * 201),
            ("country_code", "ZZ"),
            ("base_currency", "XAU"),
            ("timezone", "Mars/Base"),
            ("language", "uz"),
            ("email", "nope"),
            ("website", "ftp://x.tj"),
            ("phone", "12"),
            ("tax_identification_number", "$$$"),
            ("legal_name", "x" * 256),
        ],
    )
    def test_invalid_values(self, field: str, value: str) -> None:
        data: dict[str, Any] = {"name": "Dilshod Market", field: value}
        with pytest.raises(ValidationError) as exc:
            BusinessCreate(**data)
        assert field in _fields(exc.value)

    @pytest.mark.parametrize("field", ["id", "status", "created_by", "owner_id", "role", "version"])
    def test_mass_assignment_is_rejected(self, field: str) -> None:
        with pytest.raises(ValidationError) as exc:
            BusinessCreate(name="Dilshod Market", **{field: "x"})
        assert exc.value.errors()[0]["type"] == "extra_forbidden"


class TestBusinessUpdates:
    def test_changes_contain_only_sent_fields(self) -> None:
        assert BusinessUpdate(city="Khujand", version=2).changes() == {"city": "Khujand"}
        assert BusinessUpdate(phone="").changes() == {"phone": None}

    @pytest.mark.parametrize("field", ["name", "country_code"])
    def test_required_fields_cannot_be_cleared(self, field: str) -> None:
        with pytest.raises(ValidationError):
            BusinessUpdate(**{field: None})

    def test_settings_update(self) -> None:
        assert BusinessSettingsUpdate(base_currency="usd", language="ru").changes() == {
            "base_currency": "USD",
            "language": "ru",
        }
        with pytest.raises(ValidationError):
            BusinessSettingsUpdate(timezone=None)


class TestAuthSchemas:
    @pytest.mark.parametrize(
        ("raw", "normalized"),
        [
            ("+992 90 123-45-67", "+992901234567"),
            ("00992901234567", "+992901234567"),
            ("+1 (415) 555-0100", "+14155550100"),
        ],
    )
    def test_phone_normalized_to_e164(self, raw: str, normalized: str) -> None:
        request = RegisterRequest(phone=raw, password="x", full_name="Rustam Karimov")
        assert request.phone == normalized

    @pytest.mark.parametrize("phone", ["901234567", "+0992901234567", "+992", "+99290123456789012", "phone"])
    def test_invalid_phone(self, phone: str) -> None:
        with pytest.raises(ValidationError) as exc:
            RegisterRequest(phone=phone, password="x", full_name="Rustam Karimov")
        assert "international format" in str(exc.value)

    def test_register_defaults_and_forbidden_fields(self) -> None:
        assert (
            RegisterRequest(phone="+992901234567", password="x", full_name="Ali Valiev").preferred_language
            == "tg"
        )
        with pytest.raises(ValidationError):
            RegisterRequest.model_validate(
                {"phone": "+992901234567", "password": "x", "full_name": "Ali Valiev", "is_active": False}
            )
        with pytest.raises(ValidationError):
            RegisterRequest.model_validate(
                {
                    "phone": "+992901234567",
                    "password": "x",
                    "full_name": "Ali Valiev",
                    "must_change_password": False,
                }
            )

    def test_login_accepts_any_short_phone_string(self) -> None:
        assert LoginRequest(phone="not-a-phone", password="x").phone == "not-a-phone"

    def test_update_me(self) -> None:
        assert UpdateMeRequest(email="").changes() == {"email": None}
        assert UpdateMeRequest(preferred_language="ru").changes() == {"preferred_language": "ru"}
        with pytest.raises(ValidationError):
            UpdateMeRequest(full_name=None)
        with pytest.raises(ValidationError):
            UpdateMeRequest.model_validate({"phone": "+992900000000"})


class TestMemberSchemas:
    def test_seller_create(self) -> None:
        seller = SellerCreate(
            phone="+992 93 000 11 22", full_name="Seller One", temporary_password="Temp-pass-9"
        )
        assert seller.phone == "+992930001122"
        with pytest.raises(ValidationError):
            SellerCreate.model_validate(
                {"phone": "+992930001122", "full_name": "S One", "temporary_password": "x", "role": "owner"}
            )

    def test_status_values(self) -> None:
        assert MemberStatusUpdate(status="deactivated").status.value == "deactivated"
        with pytest.raises(ValidationError):
            MemberStatusUpdate(status="deleted")
