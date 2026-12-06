"""Change guards owned by Module 02 (see app/core/guards.py)."""

from sqlalchemy.orm import Session

from app.core.guards import GuardContext
from app.repositories.product_repository import ProductRepository


class ProductsExistGuard:
    """Blocks a base-currency change once the business has any product (active or deactivated).

    Every product has a selling price, so "products with prices exist" == "any product exists".
    """

    reason = "products_exist"

    def blocks(self, session: Session, context: GuardContext) -> bool:
        return ProductRepository(session).business_has_products(context.business_id)
