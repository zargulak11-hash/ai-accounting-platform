"""Internal read interface of the product catalog for other modules (no HTTP).

Modules 03 (stock) and 04 (checkout) use this instead of querying catalog tables (ARCHITECTURE §3).

IMPORTANT: these methods do NOT authorize. The calling service must already have authorized the caller with
``BusinessAccessService.authorize`` and must pass that authorized ``business_id``. Every query is scoped to
it, so a product of another business is never returned.
"""

import uuid
from collections.abc import Collection

from sqlalchemy.orm import Session

from app.core.units import UNITS, Unit, UnitInfo
from app.models.product import Product, ProductStatus
from app.repositories.product_repository import ProductRepository


def is_sellable(product: Product) -> bool:
    """Only active products may be sold or received (enforced by Modules 03/04)."""
    return product.status == ProductStatus.ACTIVE.value


def unit_info(product: Product) -> UnitInfo:
    """Quantity rules of the product's unit (``fractional``, ``quantity_decimals``)."""
    return UNITS[Unit(product.unit)]


class ProductCatalog:
    def __init__(self, session: Session) -> None:
        self._repo = ProductRepository(session)

    def get_for_business(self, business_id: uuid.UUID, product_id: uuid.UUID) -> Product | None:
        return self._repo.get_product(business_id, product_id)

    def get_many_for_business(
        self, business_id: uuid.UUID, product_ids: Collection[uuid.UUID]
    ) -> dict[uuid.UUID, Product]:
        return {p.id: p for p in self._repo.get_products(business_id, product_ids)}

    def find_by_barcode(self, business_id: uuid.UUID, barcode: str) -> Product | None:
        return self._repo.find_by_barcode(business_id, barcode)
