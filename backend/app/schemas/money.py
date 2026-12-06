"""Money fields: Decimal inside the application, decimal STRINGS in JSON (docs/mini/ARCHITECTURE.md §6).

Requests must send amounts as strings ("7", "7.5", "7.50"). JSON numbers are rejected with 422 so a
client can never lose precision through binary floating point. Negative amounts, exponents, NaN/Infinity,
signs and empty strings are rejected. Responses always render 2 to 4 decimals ("7.00", "3.50", "0.125").
"""

import re
from decimal import Decimal
from typing import Annotated, Any

from pydantic import BeforeValidator, PlainSerializer, WithJsonSchema

from app.models.product import MONEY_PRECISION, MONEY_SCALE

MAX_INTEGER_DIGITS = MONEY_PRECISION - MONEY_SCALE  # 15 → amounts below 10^15
SELLING_PRICE_DECIMALS = 2
PURCHASE_PRICE_DECIMALS = 4

_AMOUNT = re.compile(r"^(?P<whole>[0-9]+)(?:\.(?P<frac>[0-9]+))?$")
_SCALE = Decimal(1).scaleb(-MONEY_SCALE)  # Decimal("0.0001")
_MIN_RESPONSE_DECIMALS = 2


def parse_amount(value: Any, *, decimals: int) -> Decimal:
    """Parse a non-negative decimal string with at most ``decimals`` fractional digits."""
    if not isinstance(value, str):
        msg = 'Send the amount as a decimal string, for example "12.50".'
        raise ValueError(msg)  # a ValueError becomes a 422 field error in Pydantic
    match = _AMOUNT.fullmatch(value.strip())
    if match is None:
        msg = 'Enter an amount of zero or more, for example "12.50".'
        raise ValueError(msg)
    if len(match["whole"].lstrip("0")) > MAX_INTEGER_DIGITS:
        msg = "The amount is too large."
        raise ValueError(msg)
    if match["frac"] is not None and len(match["frac"]) > decimals:
        msg = f"Use at most {decimals} decimal places."
        raise ValueError(msg)
    return Decimal(match.group(0))


def format_amount(value: Decimal) -> str:
    """Render with at least 2 and at most 4 decimals: 7 → "7.00", 3.5000 → "3.50", 0.1250 → "0.125"."""
    whole, _, frac = f"{value.quantize(_SCALE):f}".partition(".")
    return f"{whole}.{frac.rstrip('0').ljust(_MIN_RESPONSE_DECIMALS, '0')}"


def _required(decimals: int) -> BeforeValidator:
    return BeforeValidator(lambda v: parse_amount(v, decimals=decimals))


def _optional(decimals: int) -> BeforeValidator:
    return BeforeValidator(lambda v: None if v is None else parse_amount(v, decimals=decimals))


def _input_schema(decimals: int, *, nullable: bool) -> WithJsonSchema:
    schema: dict[str, Any] = {
        "type": "string",
        "pattern": rf"^[0-9]{{1,{MAX_INTEGER_DIGITS}}}(\.[0-9]{{1,{decimals}}})?$",
        "examples": ["12.50"],
        "description": f"Decimal string, ≥ 0, at most {decimals} decimal places. JSON numbers are rejected.",
    }
    if nullable:
        schema = {"anyOf": [schema, {"type": "null"}]}
    return WithJsonSchema(schema, mode="validation")


SellingPriceIn = Annotated[
    Decimal, _required(SELLING_PRICE_DECIMALS), _input_schema(SELLING_PRICE_DECIMALS, nullable=False)
]
OptionalSellingPriceIn = Annotated[
    Decimal | None, _optional(SELLING_PRICE_DECIMALS), _input_schema(SELLING_PRICE_DECIMALS, nullable=True)
]
PurchasePriceIn = Annotated[
    Decimal | None, _optional(PURCHASE_PRICE_DECIMALS), _input_schema(PURCHASE_PRICE_DECIMALS, nullable=True)
]

MoneyOut = Annotated[
    Decimal,
    PlainSerializer(format_amount, return_type=str),
    WithJsonSchema({"type": "string", "examples": ["12.50"]}, mode="serialization"),
]
