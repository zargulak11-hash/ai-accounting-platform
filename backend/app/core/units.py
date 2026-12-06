"""Units of measure for products (Module 02) — fixed reference data approved by the product owner.

Codes are stable identifiers stored on products and must never be renamed. Labels may be reworded
without a migration. ``fractional`` / ``quantity_decimals`` tell Modules 03 (stock) and 04 (checkout)
which quantities are valid; Module 02 itself stores no quantities.

Adding a unit is a code change plus a migration that replaces the ``ck_products_unit_valid`` CHECK.
"""

from dataclasses import dataclass
from enum import StrEnum
from types import MappingProxyType

FRACTIONAL_QUANTITY_DECIMALS = 3


class Unit(StrEnum):
    PCS = "pcs"
    PACK = "pack"
    BOX = "box"
    KG = "kg"
    G = "g"
    L = "l"
    ML = "ml"
    M = "m"


DEFAULT_UNIT = Unit.PCS


@dataclass(frozen=True, slots=True)
class UnitLabels:
    tg: str
    ru: str
    en: str


@dataclass(frozen=True, slots=True)
class UnitInfo:
    code: Unit
    fractional: bool
    labels: UnitLabels

    @property
    def quantity_decimals(self) -> int:
        return FRACTIONAL_QUANTITY_DECIMALS if self.fractional else 0


def _unit(code: Unit, fractional: bool, tg: str, ru: str, en: str) -> UnitInfo:
    return UnitInfo(code=code, fractional=fractional, labels=UnitLabels(tg=tg, ru=ru, en=en))


# Display order of the unit list. Label wording: open item O-02 (native-speaker review).
UNITS: MappingProxyType[Unit, UnitInfo] = MappingProxyType(
    {
        Unit.PCS: _unit(Unit.PCS, False, "дона", "шт", "pcs"),
        Unit.PACK: _unit(Unit.PACK, False, "баста", "упак", "pack"),
        Unit.BOX: _unit(Unit.BOX, False, "қуттӣ", "кор", "box"),
        Unit.KG: _unit(Unit.KG, True, "кг", "кг", "kg"),
        Unit.G: _unit(Unit.G, True, "г", "г", "g"),  # noqa: RUF001 - Cyrillic labels are intended
        Unit.L: _unit(Unit.L, True, "л", "л", "l"),
        Unit.ML: _unit(Unit.ML, True, "мл", "мл", "ml"),
        Unit.M: _unit(Unit.M, True, "м", "м", "m"),
    }
)
