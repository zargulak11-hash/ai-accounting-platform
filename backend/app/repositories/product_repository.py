"""Data access for the product catalog (Module 02).

Tenant isolation rule: every method takes the AUTHORIZED ``business_id`` and filters on it — including
lookups by product, category or barcode id — so an id from another business behaves like a random id.
Repositories never commit; services own transactions.
"""

import uuid
from collections.abc import Collection
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Integer, Select, UnaryExpression, exists, func, or_, select
from sqlalchemy.orm import Session

from app.models.product import (
    CategoryStatus,
    Product,
    ProductBarcode,
    ProductCategory,
    ProductStatus,
)
from app.schemas.product import CategoryFilter, ProductSort, StatusFilter

_SORT_COLUMNS: dict[ProductSort, UnaryExpression[Any]] = {
    ProductSort.NAME_ASC: func.lower(Product.name).asc(),
    ProductSort.NAME_DESC: func.lower(Product.name).desc(),
    ProductSort.CREATED_ASC: Product.created_at.asc(),
    ProductSort.CREATED_DESC: Product.created_at.desc(),
    ProductSort.UPDATED_ASC: Product.updated_at.asc(),
    ProductSort.UPDATED_DESC: Product.updated_at.desc(),
    ProductSort.PRICE_ASC: Product.selling_price.asc(),
    ProductSort.PRICE_DESC: Product.selling_price.desc(),
}


@dataclass(frozen=True, slots=True)
class ProductListQuery:
    business_id: uuid.UUID
    search: str | None
    status: StatusFilter
    category: CategoryFilter | None
    has_barcode: bool | None
    sort: ProductSort
    offset: int
    limit: int


@dataclass(frozen=True, slots=True)
class BarcodeConflict:
    barcode: str
    product_name: str


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class ProductRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    # ----------------------------------------------------------------- writes

    def add(self, entity: Product | ProductCategory | ProductBarcode) -> None:
        self._session.add(entity)

    # ----------------------------------------------------------------- products

    def get_product(
        self,
        business_id: uuid.UUID,
        product_id: uuid.UUID,
        *,
        for_update: bool = False,
        refresh: bool = False,
    ) -> Product | None:
        stmt = select(Product).where(Product.business_id == business_id, Product.id == product_id)
        if for_update:
            stmt = stmt.with_for_update(of=Product)
        if refresh or for_update:
            stmt = stmt.execution_options(populate_existing=True)
        return self._session.scalars(stmt).unique().one_or_none()

    def get_products(self, business_id: uuid.UUID, product_ids: Collection[uuid.UUID]) -> list[Product]:
        if not product_ids:
            return []
        stmt = select(Product).where(Product.business_id == business_id, Product.id.in_(list(product_ids)))
        return list(self._session.scalars(stmt).unique())

    def find_by_barcode(self, business_id: uuid.UUID, barcode: str) -> Product | None:
        stmt = (
            select(Product)
            .join(
                ProductBarcode,
                (ProductBarcode.business_id == Product.business_id)
                & (ProductBarcode.product_id == Product.id),
            )
            .where(ProductBarcode.business_id == business_id, ProductBarcode.barcode == barcode)
        )
        return self._session.scalars(stmt).unique().one_or_none()

    def list_products(self, query: ProductListQuery) -> tuple[list[Product], int]:
        base = self._filtered(select(Product).where(Product.business_id == query.business_id), query)
        count_stmt = select(func.count()).select_from(base.with_only_columns(Product.id).subquery())
        total = int(self._session.execute(count_stmt).scalar_one())
        page_stmt = (
            base.order_by(_SORT_COLUMNS[query.sort], Product.id).offset(query.offset).limit(query.limit)
        )
        return list(self._session.scalars(page_stmt).unique()), total

    @staticmethod
    def _filtered(stmt: Select[Product], query: ProductListQuery) -> Select[Product]:
        if query.status is not StatusFilter.ALL:
            stmt = stmt.where(Product.status == ProductStatus(query.status.value).value)
        if query.category is not None:
            if query.category.without_category:
                stmt = stmt.where(Product.category_id.is_(None))
            else:
                stmt = stmt.where(Product.category_id == query.category.category_id)
        has_barcode = exists().where(
            ProductBarcode.business_id == Product.business_id, ProductBarcode.product_id == Product.id
        )
        if query.has_barcode is True:
            stmt = stmt.where(has_barcode)
        elif query.has_barcode is False:
            stmt = stmt.where(~has_barcode)
        if query.search:
            name_pattern = f"%{_escape_like(query.search)}%"
            sku_pattern = f"{_escape_like(query.search.upper())}%"
            barcode_match = exists().where(
                ProductBarcode.business_id == Product.business_id,
                ProductBarcode.product_id == Product.id,
                ProductBarcode.barcode == query.search,
            )
            stmt = stmt.where(
                or_(
                    Product.name.ilike(name_pattern, escape="\\"),
                    Product.sku_normalized.like(sku_pattern, escape="\\"),
                    barcode_match,
                )
            )
        return stmt

    def sku_taken(
        self, business_id: uuid.UUID, sku_normalized: str, *, exclude_product_id: uuid.UUID | None = None
    ) -> bool:
        stmt = select(Product.id).where(
            Product.business_id == business_id, Product.sku_normalized == sku_normalized
        )
        if exclude_product_id is not None:
            stmt = stmt.where(Product.id != exclude_product_id)
        return self._session.execute(stmt.limit(1)).first() is not None

    def find_barcode_conflict(
        self, business_id: uuid.UUID, barcodes: Collection[str]
    ) -> BarcodeConflict | None:
        """The first of ``barcodes`` already used in THIS business, with the product that uses it."""
        if not barcodes:
            return None
        stmt = (
            select(ProductBarcode.barcode, Product.name)
            .join(
                Product,
                (Product.business_id == ProductBarcode.business_id)
                & (Product.id == ProductBarcode.product_id),
            )
            .where(ProductBarcode.business_id == business_id, ProductBarcode.barcode.in_(list(barcodes)))
            .order_by(ProductBarcode.barcode)
            .limit(1)
        )
        row = self._session.execute(stmt).first()
        return None if row is None else BarcodeConflict(barcode=row[0], product_name=row[1])

    def get_barcode(
        self, business_id: uuid.UUID, product_id: uuid.UUID, barcode_id: uuid.UUID
    ) -> ProductBarcode | None:
        stmt = select(ProductBarcode).where(
            ProductBarcode.id == barcode_id,
            ProductBarcode.product_id == product_id,
            ProductBarcode.business_id == business_id,
        )
        return self._session.scalar(stmt)

    def business_has_products(self, business_id: uuid.UUID) -> bool:
        """Any product of the business, in any status (used by the base-currency guard)."""
        stmt = select(exists().where(Product.business_id == business_id))
        return bool(self._session.execute(stmt).scalar_one())

    # ----------------------------------------------------------------- categories

    def get_category(self, business_id: uuid.UUID, category_id: uuid.UUID) -> ProductCategory | None:
        stmt = select(ProductCategory).where(
            ProductCategory.business_id == business_id, ProductCategory.id == category_id
        )
        return self._session.scalar(stmt)

    def list_categories(
        self, business_id: uuid.UUID, status: StatusFilter
    ) -> list[tuple[ProductCategory, int]]:
        counts = (
            select(Product.category_id, func.count().label("n"))
            .where(Product.business_id == business_id, Product.status == ProductStatus.ACTIVE.value)
            .group_by(Product.category_id)
            .subquery()
        )
        stmt = (
            select(ProductCategory, func.coalesce(counts.c.n, 0).cast(Integer))
            .outerjoin(counts, counts.c.category_id == ProductCategory.id)
            .where(ProductCategory.business_id == business_id)
            .order_by(func.lower(ProductCategory.name), ProductCategory.id)
        )
        if status is not StatusFilter.ALL:
            stmt = stmt.where(ProductCategory.status == CategoryStatus(status.value).value)
        return [(category, int(n)) for category, n in self._session.execute(stmt).all()]

    def count_active_products(self, business_id: uuid.UUID, category_id: uuid.UUID) -> int:
        stmt = select(func.count()).where(
            Product.business_id == business_id,
            Product.category_id == category_id,
            Product.status == ProductStatus.ACTIVE.value,
        )
        return int(self._session.execute(stmt).scalar_one())

    def category_name_taken(
        self, business_id: uuid.UUID, name_normalized: str, *, exclude_category_id: uuid.UUID | None = None
    ) -> bool:
        stmt = select(ProductCategory.id).where(
            ProductCategory.business_id == business_id, ProductCategory.name_normalized == name_normalized
        )
        if exclude_category_id is not None:
            stmt = stmt.where(ProductCategory.id != exclude_category_id)
        return self._session.execute(stmt.limit(1)).first() is not None
