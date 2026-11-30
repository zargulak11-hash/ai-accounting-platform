"""Request/response schemas for businesses and business settings (Module 01)."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.business import BusinessStatus
from app.schemas.fields import (
    Address,
    BusinessName,
    City,
    ContactPhone,
    CountryCode,
    CurrencyCode,
    Email,
    Identifier,
    LegalName,
    RequestModel,
    SupportedLanguage,
    TimeZone,
    Url,
)

DEFAULT_COUNTRY = "TJ"
DEFAULT_CURRENCY = "TJS"
DEFAULT_TIMEZONE = "Asia/Dushanbe"


class DateFormat(StrEnum):
    DAY_MONTH_YEAR_DOT = "DD.MM.YYYY"
    ISO = "YYYY-MM-DD"
    DAY_MONTH_YEAR_SLASH = "DD/MM/YYYY"
    MONTH_DAY_YEAR_SLASH = "MM/DD/YYYY"


class BusinessStatusFilter(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"
    ALL = "all"


class BusinessSort(StrEnum):
    NAME_ASC = "name"
    NAME_DESC = "-name"
    CREATED_ASC = "created_at"
    CREATED_DESC = "-created_at"
    UPDATED_ASC = "updated_at"
    UPDATED_DESC = "-updated_at"


# --------------------------------------------------------------------------- requests


class BusinessProfileFields(RequestModel):
    """Optional identity/contact fields shared by create and update."""

    legal_name: LegalName = Field(default=None, examples=["Dilshod Market LLC"])
    registration_number: Identifier = Field(default=None, examples=["0110012345"])
    tax_identification_number: Identifier = Field(default=None, examples=["510012345"])
    city: City = Field(default=None, examples=["Dushanbe"])
    address: Address = Field(default=None, examples=["Rudaki Avenue 10"])
    phone: ContactPhone = Field(default=None, examples=["+992 37 221 00 00"])
    email: Email = Field(default=None, examples=["shop@example.tj"])
    website: Url = Field(default=None, examples=["https://example.tj"])
    logo_url: Url = Field(default=None, examples=["https://cdn.example.tj/logo.png"])


class BusinessCreate(BusinessProfileFields):
    """Create a business. Only ``name`` is required; everything else has a safe default."""

    name: BusinessName
    country_code: CountryCode = DEFAULT_COUNTRY
    base_currency: CurrencyCode = DEFAULT_CURRENCY
    timezone: TimeZone = DEFAULT_TIMEZONE
    language: SupportedLanguage = SupportedLanguage.TG
    date_format: DateFormat = DateFormat.DAY_MONTH_YEAR_DOT


_NON_NULLABLE_UPDATE_FIELDS = ("name", "country_code")


class BusinessUpdate(BusinessProfileFields):
    """Partial update of identity data. Send only the fields to change.

    Optional fields are cleared with ``null`` or ``""``; ``name`` and ``country_code`` cannot be cleared.
    Currency, time zone and language are changed via the settings endpoint.
    ``version`` (optional) enables optimistic locking: a mismatch returns 409 VERSION_CONFLICT.
    """

    name: BusinessName | None = None
    country_code: CountryCode | None = None
    version: int | None = Field(default=None, ge=1, description="Current version for optimistic locking.")

    @model_validator(mode="after")
    def _required_fields_not_cleared(self) -> Self:
        for field_name in _NON_NULLABLE_UPDATE_FIELDS:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                msg = f"{field_name} cannot be empty."
                raise ValueError(msg)
        return self

    def changes(self) -> dict[str, Any]:
        """Fields explicitly sent by the client (excluding the locking ``version``)."""
        return self.model_dump(include=self.model_fields_set - {"version"})


class BusinessSettingsUpdate(RequestModel):
    """Partial update of business settings. Values can be changed but not cleared."""

    base_currency: CurrencyCode | None = None
    timezone: TimeZone | None = None
    language: SupportedLanguage | None = None
    date_format: DateFormat | None = None
    version: int | None = Field(default=None, ge=1, description="Current version for optimistic locking.")

    @model_validator(mode="after")
    def _no_nulls(self) -> Self:
        cleared = [f for f in self.model_fields_set - {"version"} if getattr(self, f) is None]
        if cleared:
            msg = f"{', '.join(sorted(cleared))} cannot be empty."
            raise ValueError(msg)
        return self

    def changes(self) -> dict[str, Any]:
        return self.model_dump(include=self.model_fields_set - {"version"}, mode="json")


# --------------------------------------------------------------------------- responses


class _ResponseModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class BusinessSummary(_ResponseModel):
    """Compact representation for business lists and the business switcher."""

    id: uuid.UUID
    name: str
    city: str | None
    logo_url: str | None
    base_currency: str
    status: BusinessStatus
    my_role: str
    created_at: datetime
    updated_at: datetime


class BusinessListResponse(BaseModel):
    items: list[BusinessSummary]
    page: int
    page_size: int
    total: int


class BusinessResponse(_ResponseModel):
    """Full business representation (internal fields such as normalized identifiers are excluded)."""

    id: uuid.UUID
    name: str
    legal_name: str | None
    registration_number: str | None
    tax_identification_number: str | None
    country_code: str
    city: str | None
    address: str | None
    phone: str | None
    email: str | None
    website: str | None
    logo_url: str | None
    base_currency: str
    timezone: str
    status: BusinessStatus
    deactivated_at: datetime | None
    my_role: str
    my_permissions: list[str]
    version: int
    created_at: datetime
    updated_at: datetime


class BusinessSettingsResponse(_ResponseModel):
    business_id: uuid.UUID
    base_currency: str
    timezone: str
    language: SupportedLanguage
    date_format: DateFormat
    version: int
    updated_at: datetime
