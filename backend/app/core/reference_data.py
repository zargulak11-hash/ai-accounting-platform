"""International reference data and normalization helpers.

* Countries: ISO 3166-1 alpha-2 (pycountry).
* Currencies: ISO 4217 alphabetic codes (pycountry).
* Time zones: IANA identifiers (zoneinfo + tzdata package, so it also works on Windows).
"""

import re
from functools import lru_cache
from zoneinfo import ZoneInfoNotFoundError, available_timezones

import pycountry

# Historic / fund / precious-metal codes that are valid ISO 4217 entries but must not be used as a
# company's base currency.
_NON_OPERATING_CURRENCIES = frozenset(
    {
        "XAG",
        "XAU",
        "XBA",
        "XBB",
        "XBC",
        "XBD",
        "XDR",
        "XPD",
        "XPT",
        "XSU",
        "XTS",
        "XUA",
        "XXX",
        "BOV",
        "CHE",
        "CHW",
        "CLF",
        "COU",
        "MXV",
        "USN",
        "UYI",
        "UYW",
    }
)

_IDENTIFIER_STRIP = re.compile(r"[^0-9A-Z]")


@lru_cache
def country_codes() -> frozenset[str]:
    return frozenset(c.alpha_2 for c in pycountry.countries)


@lru_cache
def currency_codes() -> frozenset[str]:
    return frozenset(c.alpha_3 for c in pycountry.currencies) - _NON_OPERATING_CURRENCIES


@lru_cache
def timezone_ids() -> frozenset[str]:
    return frozenset(available_timezones())


def country_name(code: str) -> str | None:
    country = pycountry.countries.get(alpha_2=code)
    return None if country is None else str(country.name)


def normalize_country_code(value: str) -> str:
    code = value.strip().upper()
    if code not in country_codes():
        msg = "Enter a valid 2-letter country code (ISO 3166-1), for example UZ, US or DE."
        raise ValueError(msg)
    return code


def normalize_currency_code(value: str) -> str:
    code = value.strip().upper()
    if code not in currency_codes():
        msg = "Enter a valid 3-letter currency code (ISO 4217), for example UZS, USD or EUR."
        raise ValueError(msg)
    return code


def validate_timezone(value: str) -> str:
    tz = value.strip()
    try:
        valid = tz in timezone_ids()
    except ZoneInfoNotFoundError:  # pragma: no cover - only if tz database is missing entirely
        valid = False
    if not valid:
        msg = "Enter a valid time zone, for example Asia/Tashkent, Europe/Berlin or UTC."
        raise ValueError(msg)
    return tz


def normalize_identifier(value: str) -> str:
    """Canonical form of a registration/tax number used for duplicate detection.

    Upper-cases and removes spaces, dashes, dots, slashes and other separators so that
    "123-456 789" and "123456789" are recognised as the same number.
    """
    return _IDENTIFIER_STRIP.sub("", value.upper())
