"""Composition root for change guards — the ONLY module that knows guards of several modules.

Import rules that keep this free of circular imports:

* ``app.core.guards`` is generic (no models, no services).
* Guard modules (``product_guards`` …) import only their own repositories, never another module's services.
* Protected services (``business_service``, ``product_service``) import this module; no guard module may
  import those services.

Later modules register here: Module 03 a stock-movement guard for ``PRODUCT_UNIT_CHANGE``, Module 04 a
sales guard for ``BASE_CURRENCY_CHANGE``.
"""

from functools import lru_cache

from app.core.guards import ChangeGuardRegistry, GuardedChange
from app.services.product_guards import ProductsExistGuard


def build_default_guard_registry() -> ChangeGuardRegistry:
    registry = ChangeGuardRegistry()
    registry.register(GuardedChange.BASE_CURRENCY_CHANGE, ProductsExistGuard())
    return registry


@lru_cache
def default_guard_registry() -> ChangeGuardRegistry:
    """Process-wide registry (built once; never mutated after construction)."""
    return build_default_guard_registry()
