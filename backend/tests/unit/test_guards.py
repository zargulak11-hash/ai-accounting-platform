"""Change-guard registry (pure) and import-order safety of the composition root."""

import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy.orm import Session

from app.core.guards import ChangeGuardRegistry, GuardContext, GuardedChange
from app.services.guard_registry import build_default_guard_registry
from app.services.product_guards import ProductsExistGuard

BACKEND_DIR = Path(__file__).resolve().parents[2]


class _Guard:
    def __init__(self, reason: str, *, blocks: bool) -> None:
        self.reason = reason
        self._blocks = blocks
        self.seen: list[GuardContext] = []

    def blocks(self, session: Session, context: GuardContext) -> bool:
        self.seen.append(context)
        return self._blocks


_SESSION = Session()  # never used for queries by the fake guards


def test_empty_registry_allows_every_change() -> None:
    registry = ChangeGuardRegistry()
    ctx = GuardContext(business_id=uuid.uuid4())
    for change in GuardedChange:
        assert registry.blocking_reasons(change, _SESSION, ctx) == []


def test_only_blocking_guards_of_the_requested_change_are_reported() -> None:
    registry = ChangeGuardRegistry()
    allow, block = _Guard("allow", blocks=False), _Guard("block", blocks=True)
    other = _Guard("other_change", blocks=True)
    registry.register(GuardedChange.BASE_CURRENCY_CHANGE, allow)
    registry.register(GuardedChange.BASE_CURRENCY_CHANGE, block)
    registry.register(GuardedChange.PRODUCT_UNIT_CHANGE, other)
    ctx = GuardContext(business_id=uuid.uuid4())

    assert registry.blocking_reasons(GuardedChange.BASE_CURRENCY_CHANGE, _SESSION, ctx) == ["block"]
    assert allow.seen == block.seen == [ctx]
    assert other.seen == []


def test_guards_for_returns_an_immutable_snapshot() -> None:
    registry = ChangeGuardRegistry()
    registry.register(GuardedChange.PRODUCT_UNIT_CHANGE, _Guard("g", blocks=True))
    snapshot = registry.guards_for(GuardedChange.PRODUCT_UNIT_CHANGE)
    assert isinstance(snapshot, tuple)
    assert len(snapshot) == 1


def test_default_registry_wiring() -> None:
    registry = build_default_guard_registry()
    currency_guards = registry.guards_for(GuardedChange.BASE_CURRENCY_CHANGE)
    assert [type(g) for g in currency_guards] == [ProductsExistGuard]
    # Module 02 registers no unit-change guard; Module 03 will add the stock-movement guard.
    assert registry.guards_for(GuardedChange.PRODUCT_UNIT_CHANGE) == ()


@pytest.mark.parametrize(
    "module",
    [
        "app.services.guard_registry",
        "app.services.business_service",
        "app.services.product_service",
        "app.services.product_guards",
        "app.api.deps",
    ],
)
def test_modules_import_cleanly_in_any_order(module: str) -> None:
    """Each module must be importable first in a fresh interpreter (no circular imports)."""
    completed = subprocess.run(  # noqa: S603 - fixed arguments, no shell
        [sys.executable, "-c", f"import {module}"],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert completed.returncode == 0, completed.stderr
