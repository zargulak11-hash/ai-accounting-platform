"""Reusable validated field types for request schemas.

Validation messages are written for business owners, not developers.
"""

import re
from enum import StrEnum
from typing import Annotated, Any

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    HttpUrl,
    StringConstraints,
    TypeAdapter,
    ValidationError,
)

from app.core.reference_data import (
    normalize_country_code,
    normalize_currency_code,
    normalize_identifier,
    validate_timezone,
)
from app.models.business import (
    ADDRESS_MAX,
    CITY_MAX,
    IDENTIFIER_MAX,
    LEGAL_NAME_MAX,
    NAME_MAX,
    PHONE_MAX,
    URL_MAX,
)
from app.models.user import FULL_NAME_MAX

NAME_MIN = 2
CONTACT_PHONE_MIN_DIGITS = 6
_CONTACT_PHONE_PATTERN = re.compile(r"^\+?[0-9 ()\-.]+$")
_E164_PATTERN = re.compile(r"^\+[1-9][0-9]{7,14}$")
_PHONE_SEPARATORS = re.compile(r"[\s\-().]")
_IDENTIFIER_PATTERN = re.compile(r"^[0-9A-Za-z \-./]+$")
_HTTP_URL: TypeAdapter[HttpUrl] = TypeAdapter(HttpUrl)


class SupportedLanguage(StrEnum):
    """Interface languages approved for FINLEDIQ Mini."""

    TG = "tg"
    RU = "ru"
    EN = "en"


class RequestModel(BaseModel):
    """Base for request bodies: unknown fields are rejected (mass-assignment protection)."""

    model_config = ConfigDict(extra="forbid")


# --------------------------------------------------------------------------- validators


def strip_to_none(value: Any) -> Any:
    """Collapse whitespace; blank strings become None so optional fields can be cleared with ""."""
    if isinstance(value, str):
        value = " ".join(value.split())
        return value or None
    return value


def normalize_login_phone(value: Any) -> Any:
    """Normalize a sign-in phone number to E.164 (e.g. "+992 90 123-45-67" → "+992901234567")."""
    if not isinstance(value, str):
        return value
    phone = _PHONE_SEPARATORS.sub("", value)
    if phone.startswith("00"):
        phone = "+" + phone[2:]
    if not _E164_PATTERN.fullmatch(phone):
        msg = "Enter the phone number in international format, for example +992 90 123 45 67."
        raise ValueError(msg)
    return phone


def _check_name(value: str) -> str:
    if not NAME_MIN <= len(value) <= NAME_MAX:
        msg = f"The name must be between {NAME_MIN} and {NAME_MAX} characters."
        raise ValueError(msg)
    return value


def _check_full_name(value: str) -> str:
    if not NAME_MIN <= len(value) <= FULL_NAME_MAX:
        msg = f"The name must be between {NAME_MIN} and {FULL_NAME_MAX} characters."
        raise ValueError(msg)
    return value


def _check_identifier(value: str | None) -> str | None:
    if value is None:
        return None
    if not _IDENTIFIER_PATTERN.fullmatch(value) or not normalize_identifier(value):
        msg = "Use only letters, numbers, spaces, dashes, dots or slashes."
        raise ValueError(msg)
    return value


def _check_contact_phone(value: str | None) -> str | None:
    if value is None:
        return None
    digits = sum(ch.isdigit() for ch in value)
    if not _CONTACT_PHONE_PATTERN.fullmatch(value) or digits < CONTACT_PHONE_MIN_DIGITS:
        msg = "Enter a valid phone number, for example +992 90 123 45 67."
        raise ValueError(msg)
    return value


def _check_url(value: Any) -> Any:
    """Validate an http(s) URL. Accepts "example.com" as a shortcut for "https://example.com"."""
    value = strip_to_none(value)
    if not isinstance(value, str):
        return value
    if "://" not in value:
        value = f"https://{value}"
    try:
        url = str(_HTTP_URL.validate_python(value))
    except ValidationError:
        msg = "Enter a valid web address, for example https://example.com."
        raise ValueError(msg) from None
    if len(url) > URL_MAX:
        msg = f"The web address is too long (maximum {URL_MAX} characters)."
        raise ValueError(msg)
    return url


def _lower_email(value: str | None) -> str | None:
    return None if value is None else value.lower()


def _country(value: Any) -> Any:
    return normalize_country_code(value) if isinstance(value, str) else value


def _currency(value: Any) -> Any:
    return normalize_currency_code(value) if isinstance(value, str) else value


def _timezone(value: Any) -> Any:
    return validate_timezone(value) if isinstance(value, str) else value


# --------------------------------------------------------------------------- field types

_Strip = BeforeValidator(strip_to_none)

LoginPhone = Annotated[str, BeforeValidator(normalize_login_phone), Field(examples=["+992901234567"])]
FullName = Annotated[str, _Strip, AfterValidator(_check_full_name), Field(examples=["Rustam Karimov"])]
BusinessName = Annotated[str, _Strip, AfterValidator(_check_name), Field(examples=["Dilshod Market"])]
LegalName = Annotated[Annotated[str, StringConstraints(max_length=LEGAL_NAME_MAX)] | None, _Strip]
Identifier = Annotated[
    Annotated[str, StringConstraints(max_length=IDENTIFIER_MAX)] | None,
    _Strip,
    AfterValidator(_check_identifier),
]
City = Annotated[Annotated[str, StringConstraints(max_length=CITY_MAX)] | None, _Strip]
Address = Annotated[Annotated[str, StringConstraints(max_length=ADDRESS_MAX)] | None, _Strip]
ContactPhone = Annotated[
    Annotated[str, StringConstraints(max_length=PHONE_MAX)] | None,
    _Strip,
    AfterValidator(_check_contact_phone),
]
Email = Annotated[EmailStr | None, _Strip, AfterValidator(_lower_email)]
Url = Annotated[str | None, BeforeValidator(_check_url)]
CountryCode = Annotated[str, BeforeValidator(_country), Field(examples=["TJ"])]
CurrencyCode = Annotated[str, BeforeValidator(_currency), Field(examples=["TJS"])]
TimeZone = Annotated[str, BeforeValidator(_timezone), Field(examples=["Asia/Dushanbe"])]
# Passwords are validated by the service (policy needs the phone number); only size is bounded here
# so oversized payloads are rejected before hashing.
Password = Annotated[str, StringConstraints(min_length=1, max_length=256)]
