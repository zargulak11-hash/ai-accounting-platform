"""Change guards: let one module refuse a change because of data owned by another module.

Modules never read each other's tables (docs/mini/ARCHITECTURE.md section 3). When a change in module A
must be blocked by data in module B — e.g. the base currency (Module 01) once products exist (Module 02)
or sales exist (Module 04), or a product's unit (Module 02) once stock movements exist (Module 03) — the
owning module registers a guard, and the protected service asks the registry before changing anything.

This module is generic: it imports no models and no services. The default registry is assembled in the
composition root ``app.services.guard_registry``. Services receive a registry through their constructor so
tests can pass an empty or fake one.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from sqlalchemy.orm import Session


class GuardedChange(StrEnum):
    BASE_CURRENCY_CHANGE = "business.base_currency_change"  # context: business_id
    PRODUCT_UNIT_CHANGE = "product.unit_change"  # context: business_id, entity_id = product id


@dataclass(frozen=True, slots=True)
class GuardContext:
    """Always built from an AUTHORIZED business id, never from unchecked client input."""

    business_id: uuid.UUID
    entity_id: uuid.UUID | None = None


class ChangeGuard(Protocol):
    """A single check. ``reason`` is a stable, data-free code used in logs (never sent to clients)."""

    @property
    def reason(self) -> str: ...

    def blocks(self, session: Session, context: GuardContext) -> bool: ...


class ChangeGuardRegistry:
    def __init__(self) -> None:
        self._guards: dict[GuardedChange, list[ChangeGuard]] = {}

    def register(self, change: GuardedChange, guard: ChangeGuard) -> None:
        self._guards.setdefault(change, []).append(guard)

    def guards_for(self, change: GuardedChange) -> Sequence[ChangeGuard]:
        return tuple(self._guards.get(change, ()))

    def blocking_reasons(self, change: GuardedChange, session: Session, context: GuardContext) -> list[str]:
        """Reasons of every guard that blocks the change; an empty list means the change is allowed."""
        return [guard.reason for guard in self.guards_for(change) if guard.blocks(session, context)]
