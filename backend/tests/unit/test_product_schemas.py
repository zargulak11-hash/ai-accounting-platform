"""Pure tests (no DB): money parsing/formatting, product field validation, units."""

from decimal import Decimal
from typing import Any

import pytest
from pydantic import ValidationError

from app.core.errors import BusinessValidationError
from app.core.units import UNITS, Unit
from app.schemas.money import format_amount, parse_amount
from app.schemas.product import (
    BarcodeCreate,
    CategoryCreate,
    CategoryUpdate,
    ProductCreate,
    ProductUpdate,
    normalize_category_name,
    normalize_sku,
    parse_barcode_query,
    parse_category_filter,
)


def _create(**overrides: Any) -> ProductCreate:
    values: dict[str, Any] = {"name": "Bread", "selling_price": "3"}
    values.update(overrides)
    return ProductCreate.model_validate(values)


def _messages(exc: pytest.ExceptionInfo[ValidationError]) -> list[str]:
    return [str(e["msg"]) for e in exc.value.errors()]


class TestMoneyParsing:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("7", "7"),
            ("7.5", "7.5"),
            ("7.50", "7.50"),
            (" 0 ", "0"),
            ("0.00", "0.00"),
            ("999999999999999.99", None),
        ],
    )
    def test_accepts_decimal_strings(self, raw: str, expected: str | None) -> None:
        value = parse_amount(raw, decimals=2)
        assert isinstance(value, Decimal)
        assert value == Decimal(expected or raw.strip())

    @pytest.mark.parametrize("raw", [7, 7.5, 0, True, None, ["7"], {"v": "7"}])
    def test_rejects_non_strings_including_json_numbers(self, raw: object) -> None:
        with pytest.raises(ValueError, match="decimal string"):
            parse_amount(raw, decimals=2)

    @pytest.mark.parametrize(
        "raw",
        [
            "",
            " ",
            "-1",
            "-0",
            "+1",
            "1e3",
            "1E3",
            "NaN",
            "Infinity",
            "inf",
            "1,50",
            "1.",
            ".5",
            "1 000",
            "0x10",
        ],
    )
    def test_rejects_invalid_or_negative_strings(self, raw: str) -> None:
        with pytest.raises(ValueError, match="zero or more"):
            parse_amount(raw, decimals=2)

    def test_decimal_places_limit(self) -> None:
        assert parse_amount("1.1234", decimals=4) == Decimal("1.1234")
        with pytest.raises(ValueError, match="at most 2 decimal places"):
            parse_amount("1.123", decimals=2)
        with pytest.raises(ValueError, match="at most 4 decimal places"):
            parse_amount("1.12345", decimals=4)

    def test_magnitude_limit_matches_numeric_19_4(self) -> None:
        assert parse_amount("9" * 15, decimals=2) == Decimal("9" * 15)
        assert parse_amount("000" + "9" * 15, decimals=2) == Decimal("9" * 15)  # leading zeros do not count
        with pytest.raises(ValueError, match="too large"):
            parse_amount("1" + "0" * 15, decimals=2)

    @pytest.mark.parametrize(
        ("value", "text"),
        [
            ("7", "7.00"),
            ("7.5", "7.50"),
            ("3.5000", "3.50"),
            ("0.1250", "0.125"),
            ("0.1234", "0.1234"),
            ("0", "0.00"),
            ("123456789012345.1200", "123456789012345.12"),
        ],
    )
    def test_formatting(self, value: str, text: str) -> None:
        assert format_amount(Decimal(value)) == text


class TestProductCreate:
    def test_minimal_payload_and_defaults(self) -> None:
        data = _create()
        assert (data.unit, data.barcodes, data.sku, data.category_id) == (Unit.PCS, [], None, None)
        assert data.selling_price == Decimal(3)
        assert data.purchase_price is None

    def test_prices_must_be_strings(self) -> None:
        with pytest.raises(ValidationError):
            _create(selling_price=7)
        with pytest.raises(ValidationError):
            _create(selling_price=7.5)
        with pytest.raises(ValidationError):
            _create(purchase_price=5.2)

    def test_price_rules(self) -> None:
        assert _create(selling_price="0").selling_price == Decimal(0)  # zero selling price allowed
        below_cost = _create(selling_price="1.00", purchase_price="5.1234")
        assert below_cost.purchase_price == Decimal("5.1234")  # selling below purchase allowed
        with pytest.raises(ValidationError):
            _create(selling_price="1.234")  # selling: max 2 decimals
        with pytest.raises(ValidationError):
            _create(purchase_price="1.23456")  # purchase: max 4 decimals
        with pytest.raises(ValidationError) as exc:
            _create(selling_price=None)
        assert exc.value.errors()[0]["loc"] == ("selling_price",)

    def test_name_rules(self) -> None:
        assert _create(name="  Coca   Cola  ").name == "Coca Cola"
        for bad in ("", "  ", "A", "x" * 201):
            with pytest.raises(ValidationError):
                _create(name=bad)

    def test_description_keeps_line_breaks_and_limits_length(self) -> None:
        assert _create(description="  Line 1\nLine 2  ").description == "Line 1\nLine 2"
        assert _create(description="   ").description is None
        with pytest.raises(ValidationError):
            _create(description="x" * 2001)

    def test_sku_rules(self) -> None:
        assert _create(sku=" cola-05 ").sku == "cola-05"
        assert _create(sku="").sku is None
        assert normalize_sku("cola-05") == "COLA-05"
        for bad in ("CO LA", "cola#1", "x" * 65, "кола"):
            with pytest.raises(ValidationError):
                _create(sku=bad)

    def test_unit_codes(self) -> None:
        assert _create(unit="kg").unit is Unit.KG
        with pytest.raises(ValidationError):
            _create(unit="kilogram")

    def test_barcodes(self) -> None:
        assert _create(barcodes=[" 5449000000996 ", "abc-XYZ/1"]).barcodes == ["5449000000996", "abc-XYZ/1"]
        assert _create(barcodes=["Ab", "ab"]).barcodes == ["Ab", "ab"]  # case-sensitive
        with pytest.raises(ValidationError) as exc:
            _create(barcodes=["111", "111"])
        assert "only once" in _messages(exc)[0]
        with pytest.raises(ValidationError) as exc:
            _create(barcodes=[str(i) for i in range(11)])
        assert "at most 10" in _messages(exc)[0]
        for bad in ("", "12 34", "x" * 65, "штрих", 12345):
            with pytest.raises(ValidationError):
                _create(barcodes=[bad])

    @pytest.mark.parametrize(
        "field", ["status", "id", "business_id", "version", "sku_normalized", "currency"]
    )
    def test_unknown_or_server_fields_are_rejected(self, field: str) -> None:
        with pytest.raises(ValidationError) as exc:
            _create(**{field: "x"})
        assert exc.value.errors()[0]["type"] == "extra_forbidden"


class TestProductUpdate:
    def test_changes_contain_only_sent_fields(self) -> None:
        update = ProductUpdate.model_validate(
            {"selling_price": "7.5", "unit": "kg", "sku": None, "version": 2}
        )
        assert update.changes() == {"selling_price": Decimal("7.5"), "unit": "kg", "sku": None}
        assert update.version == 2

    @pytest.mark.parametrize("field", ["name", "unit", "selling_price"])
    def test_required_fields_cannot_be_cleared(self, field: str) -> None:
        with pytest.raises(ValidationError, match="cannot be empty"):
            ProductUpdate.model_validate({field: None})

    @pytest.mark.parametrize("field", ["barcodes", "status"])
    def test_barcodes_and_status_not_accepted(self, field: str) -> None:
        with pytest.raises(ValidationError):
            ProductUpdate.model_validate({field: []})

    def test_optional_fields_can_be_cleared(self) -> None:
        update = ProductUpdate.model_validate(
            {"description": "", "sku": None, "category_id": None, "purchase_price": None}
        )
        assert update.changes() == {
            "description": None,
            "sku": None,
            "category_id": None,
            "purchase_price": None,
        }


class TestOtherSchemas:
    def test_barcode_create_and_query(self) -> None:
        assert BarcodeCreate.model_validate({"barcode": " 4870001234567 "}).barcode == "4870001234567"
        assert parse_barcode_query(" 4870001234567\n") == "4870001234567"
        with pytest.raises(BusinessValidationError) as exc:
            parse_barcode_query("12 34")
        assert exc.value.details[0]["field"] == "barcode"

    def test_category_name_and_normalization(self) -> None:
        assert CategoryCreate.model_validate({"name": "  Soft   Drinks "}).name == "Soft Drinks"
        assert normalize_category_name("Soft  DRINKS") == normalize_category_name("soft drinks")
        with pytest.raises(ValidationError):
            CategoryCreate.model_validate({"name": "x"})
        with pytest.raises(ValidationError):
            CategoryCreate.model_validate({"name": "x" * 101})

    def test_category_filter(self) -> None:
        assert parse_category_filter(None) is None
        none_filter = parse_category_filter("none")
        assert none_filter is not None
        assert none_filter.without_category
        some = parse_category_filter("0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d")
        assert some is not None
        assert str(some.category_id) == "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d"
        with pytest.raises(BusinessValidationError) as exc:
            parse_category_filter("drinks")
        assert exc.value.details[0]["field"] == "category_id"


_TOO_LONG_NORMALIZED = (
    'The category name is too long (maximum 100 characters; some letters, such as "ß", count as two).'
)


class TestCategoryNameNormalizedLength:
    """F-01: case folding can lengthen a name; the normalized key must still fit VARCHAR(100)."""

    def test_folding_expands_some_letters(self) -> None:
        assert normalize_category_name("Straße") == "strasse"
        assert normalize_category_name("Ofﬁce") == "office"  # the "ﬁ" ligature folds to two letters
        assert normalize_category_name("  Soft \t  DRINKS ") == "soft drinks"

    @pytest.mark.parametrize(
        "name",
        [
            "x" * 100,  # 100 ASCII characters, normalized to 100
            "ß" * 50,  # 50 characters, normalized to exactly 100
            "a" * 98 + "ß",  # 99 characters, normalized to exactly 100
            "Straße",
        ],
    )
    @pytest.mark.parametrize("schema", [CategoryCreate, CategoryUpdate])
    def test_accepted_when_normalized_name_fits(
        self, schema: type[CategoryCreate] | type[CategoryUpdate], name: str
    ) -> None:
        assert len(normalize_category_name(name)) <= 100
        assert schema.model_validate({"name": name}).name == name

    @pytest.mark.parametrize(
        "name",
        [
            "ß" * 100,  # 100 characters, normalized to 200
            "ß" * 51,  # 51 characters, normalized to 102
            "a" * 99 + "ß",  # 100 characters, normalized to 101
            "ﬁ" * 60,  # 60 ligatures, normalized to 120
        ],
    )
    @pytest.mark.parametrize("schema", [CategoryCreate, CategoryUpdate])
    def test_rejected_when_normalized_name_is_too_long(
        self, schema: type[CategoryCreate] | type[CategoryUpdate], name: str
    ) -> None:
        assert len(name) <= 100  # passes the plain length rule; only the normalized key is too long
        with pytest.raises(ValidationError) as exc:
            schema.model_validate({"name": name})
        assert _messages(exc) == [f"Value error, {_TOO_LONG_NORMALIZED}"]
        assert exc.value.errors()[0]["loc"] == ("name",)

    def test_trimming_and_collapsing_happen_before_the_check(self) -> None:
        padded = "  " + "ß" * 25 + "   " + "ß" * 24 + "  "  # 50 characters after collapsing → 99 normalized
        name = CategoryCreate.model_validate({"name": padded}).name
        assert name == "ß" * 25 + " " + "ß" * 24
        assert len(normalize_category_name(name)) == 99


class TestUnits:
    def test_approved_units_and_precision(self) -> None:
        assert [u.value for u in UNITS] == ["pcs", "pack", "box", "kg", "g", "l", "ml", "m"]
        whole = {code for code, info in UNITS.items() if not info.fractional}
        assert whole == {Unit.PCS, Unit.PACK, Unit.BOX}
        assert all(info.quantity_decimals == (3 if info.fractional else 0) for info in UNITS.values())
        assert all(info.labels.tg and info.labels.ru and info.labels.en for info in UNITS.values())
