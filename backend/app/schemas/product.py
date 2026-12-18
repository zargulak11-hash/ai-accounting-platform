"""Request/response schemas for products, barcodes, categories and units (Module 02)."""

import re
import uuid
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.core.errors import BusinessValidationError
from app.core.units import DEFAULT_UNIT, Unit
from app.models.product import (
    BARCODE_MAX,
    CATEGORY_NAME_MAX,
    DESCRIPTION_MAX,
    MAX_BARCODES_PER_PRODUCT,
    PRODUCT_NAME_MAX,
    SKU_MAX,
    CategoryStatus,
    ProductStatus,
)
from app.schemas.fields import RequestModel, strip_to_none
from app.schemas.money import MoneyOut, OptionalSellingPriceIn, PurchasePriceIn, SellingPriceIn

NAME_MIN = 2
_SKU_PATTERN = re.compile(r"^[0-9A-Za-z\-_./]+$")
_BARCODE_PATTERN = re.compile(rf"^[!-~]{{1,{BARCODE_MAX}}}$")
_BARCODE_MESSAGE = f"A barcode has 1 to {BARCODE_MAX} letters, digits or symbols and no spaces."


class StatusFilter(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"
    ALL = "all"


class ProductSort(StrEnum):
    NAME_ASC = "name"
    NAME_DESC = "-name"
    CREATED_ASC = "created_at"
    CREATED_DESC = "-created_at"
    UPDATED_ASC = "updated_at"
    UPDATED_DESC = "-updated_at"
    PRICE_ASC = "selling_price"
    PRICE_DESC = "-selling_price"


# --------------------------------------------------------------------------- normalization


def normalize_sku(value: str) -> str:
    """Canonical SKU for uniqueness and search (case-insensitive)."""
    return value.upper()


def normalize_category_name(value: str) -> str:
    return " ".join(value.split()).casefold()


def _strip_text(value: Any) -> Any:
    """Trim the ends but keep inner line breaks (descriptions); blank → None."""
    if isinstance(value, str):
        return value.strip() or None
    return value


def _length_between(label: str, minimum: int, maximum: int) -> AfterValidator:
    def check(value: str) -> str:
        if not minimum <= len(value) <= maximum:
            msg = f"The {label} must be between {minimum} and {maximum} characters."
            raise ValueError(msg)
        return value

    return AfterValidator(check)


def _check_normalized_category_name(value: str) -> str:
    """The case-insensitive key must fit its column: case folding can lengthen a name ("ß" → "ss")."""
    if len(normalize_category_name(value)) > CATEGORY_NAME_MAX:
        msg = (
            f"The category name is too long (maximum {CATEGORY_NAME_MAX} characters; "
            'some letters, such as "ß", count as two).'
        )
        raise ValueError(msg)
    return value


def _check_sku(value: str | None) -> str | None:
    if value is None:
        return None
    if len(value) > SKU_MAX or not _SKU_PATTERN.fullmatch(value):
        msg = f"An SKU has up to {SKU_MAX} letters, digits, dashes, underscores, dots or slashes, no spaces."
        raise ValueError(msg)
    return value


def validate_barcode(value: Any) -> str:
    """Trim and check a barcode. Stored exactly as scanned (case-sensitive)."""
    if not isinstance(value, str):
        raise ValueError(_BARCODE_MESSAGE)  # a ValueError becomes a 422 field error in Pydantic
    barcode = value.strip()
    if not _BARCODE_PATTERN.fullmatch(barcode):
        raise ValueError(_BARCODE_MESSAGE)
    return barcode


def parse_barcode_query(value: str) -> str:
    """Barcode from the lookup query string → 422 VALIDATION_ERROR (field ``barcode``) if invalid."""
    try:
        return validate_barcode(value)
    except ValueError as exc:
        raise BusinessValidationError(details=[{"field": "barcode", "message": str(exc)}]) from None


@dataclass(frozen=True, slots=True)
class CategoryFilter:
    """``category_id`` list filter: a category id, or ``without_category`` for products without one."""

    category_id: uuid.UUID | None = None
    without_category: bool = False


NO_CATEGORY = "none"


def parse_category_filter(value: str | None) -> CategoryFilter | None:
    if value is None:
        return None
    if value.strip().lower() == NO_CATEGORY:
        return CategoryFilter(without_category=True)
    try:
        return CategoryFilter(category_id=uuid.UUID(value.strip()))
    except ValueError:
        message = 'Must be a valid identifier (UUID) or "none".'
        raise BusinessValidationError(details=[{"field": "category_id", "message": message}]) from None


# --------------------------------------------------------------------------- field types

ProductName = Annotated[
    str, BeforeValidator(strip_to_none), _length_between("product name", NAME_MIN, PRODUCT_NAME_MAX)
]
CategoryName = Annotated[
    str,
    BeforeValidator(strip_to_none),
    _length_between("category name", NAME_MIN, CATEGORY_NAME_MAX),
    AfterValidator(_check_normalized_category_name),
]
Description = Annotated[
    Annotated[str, StringConstraints(max_length=DESCRIPTION_MAX)] | None, BeforeValidator(_strip_text)
]
Sku = Annotated[str | None, BeforeValidator(strip_to_none), AfterValidator(_check_sku)]
Barcode = Annotated[str, BeforeValidator(validate_barcode), Field(examples=["5449000000996"])]


def _check_barcode_list(values: list[str]) -> list[str]:
    if len(values) > MAX_BARCODES_PER_PRODUCT:
        msg = f"A product can have at most {MAX_BARCODES_PER_PRODUCT} barcodes."
        raise ValueError(msg)
    if len(set(values)) != len(values):
        msg = "Each barcode may appear only once."
        raise ValueError(msg)
    return values


BarcodeList = Annotated[list[Barcode], AfterValidator(_check_barcode_list)]

_VERSION = Field(default=None, ge=1, description="Current version for optimistic locking.")


# --------------------------------------------------------------------------- requests


class ProductCreate(RequestModel):
    """Create a product. Only ``name`` and ``selling_price`` are required; ``unit`` defaults to ``pcs``."""

    name: ProductName
    description: Description = None
    sku: Sku = Field(default=None, examples=["COLA-05"])
    unit: Unit = DEFAULT_UNIT
    category_id: uuid.UUID | None = None
    purchase_price: PurchasePriceIn = None
    selling_price: SellingPriceIn
    barcodes: BarcodeList = Field(default_factory=list)


_NON_NULLABLE_PRODUCT_FIELDS = ("name", "unit", "selling_price")


class ProductUpdate(RequestModel):
    """Partial update. Barcodes and status have their own endpoints and are not accepted here.

    ``description``, ``sku``, ``category_id`` and ``purchase_price`` are cleared with ``null``.
    """

    name: ProductName | None = None
    description: Description = None
    sku: Sku = None
    unit: Unit | None = None
    category_id: uuid.UUID | None = None
    purchase_price: PurchasePriceIn = None
    selling_price: OptionalSellingPriceIn = None
    version: int | None = _VERSION

    @model_validator(mode="after")
    def _required_fields_not_cleared(self) -> Self:
        cleared = [
            f for f in _NON_NULLABLE_PRODUCT_FIELDS if f in self.model_fields_set and getattr(self, f) is None
        ]
        if cleared:
            msg = f"{', '.join(cleared)} cannot be empty."
            raise ValueError(msg)
        return self

    def changes(self) -> dict[str, Any]:
        """Fields explicitly sent (excluding ``version``), as plain column values."""
        changes = {name: getattr(self, name) for name in self.model_fields_set - {"version"}}
        if isinstance(changes.get("unit"), Unit):
            changes["unit"] = changes["unit"].value
        return changes


class BarcodeCreate(RequestModel):
    barcode: Barcode


class CategoryCreate(RequestModel):
    name: CategoryName = Field(examples=["Drinks"])


class CategoryUpdate(RequestModel):
    name: CategoryName = Field(examples=["Soft drinks"])
    version: int | None = _VERSION


# --------------------------------------------------------------------------- responses


class _ResponseModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class CategoryRef(_ResponseModel):
    id: uuid.UUID
    name: str


class ProductBarcodeResponse(_ResponseModel):
    id: uuid.UUID
    barcode: str
    created_at: datetime


class ProductResponse(BaseModel):
    """``purchase_price`` is always null for callers without ``product_cost:read`` (sellers)."""

    id: uuid.UUID
    name: str
    description: str | None
    sku: str | None
    unit: Unit
    category: CategoryRef | None
    purchase_price: MoneyOut | None
    selling_price: MoneyOut
    currency: str
    barcodes: list[ProductBarcodeResponse]
    status: ProductStatus
    deactivated_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime


class ProductListResponse(BaseModel):
    items: list[ProductResponse]
    page: int
    page_size: int
    total: int


class CategoryResponse(BaseModel):
    id: uuid.UUID
    name: str
    status: CategoryStatus
    product_count: int = Field(description="Number of ACTIVE products in this category.")
    deactivated_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime


class CategoryListResponse(BaseModel):
    items: list[CategoryResponse]
    total: int


class UnitLabelsResponse(BaseModel):
    tg: str
    ru: str
    en: str


class UnitResponse(BaseModel):
    code: Unit
    fractional: bool
    quantity_decimals: int
    labels: UnitLabelsResponse


class UnitListResponse(BaseModel):
    items: list[UnitResponse]
