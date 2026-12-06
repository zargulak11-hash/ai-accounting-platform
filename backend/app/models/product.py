"""Product catalog (Module 02): categories, products and barcodes.

Tenant safety at the database level: every table carries ``business_id``; references between catalog tables
use composite foreign keys ``(business_id, …)`` so a row can never point to another business's row.
``UNIQUE (business_id, id)`` on products is also the FK target for Modules 03 (stock) and 04 (sales).

The catalog stores no quantities: stock belongs to Module 03.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.units import Unit
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, enum_check

# Column limits (shared with request schemas).
PRODUCT_NAME_MAX = 200
DESCRIPTION_MAX = 2000
SKU_MAX = 64
UNIT_MAX = 16
BARCODE_MAX = 64
CATEGORY_NAME_MAX = 100
MAX_BARCODES_PER_PRODUCT = 10

# NUMERIC(19,4): up to 15 integer digits; Python side is always Decimal.
MONEY_PRECISION = 19
MONEY_SCALE = 4

BARCODE_PATTERN = "^[!-~]{1,64}$"  # printable ASCII, no spaces


def _money() -> Numeric[Decimal]:
    return Numeric(MONEY_PRECISION, MONEY_SCALE, asdecimal=True)


class ProductStatus(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"


class CategoryStatus(StrEnum):
    ACTIVE = "active"
    DEACTIVATED = "deactivated"


class ProductCategory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A flat, business-managed product category. Never hard-deleted (deactivate/restore)."""

    __tablename__ = "product_categories"

    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(CATEGORY_NAME_MAX), nullable=False)
    name_normalized: Mapped[str] = mapped_column(String(CATEGORY_NAME_MAX), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=CategoryStatus.ACTIVE.value,
        server_default=CategoryStatus.ACTIVE.value,
    )
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    __mapper_args__ = {"version_id_col": version}
    __table_args__ = (
        UniqueConstraint("business_id", "name_normalized"),
        UniqueConstraint("business_id", "id"),
        enum_check("status", CategoryStatus, "status_valid"),
        CheckConstraint("length(trim(name)) > 0", name="name_not_blank"),
    )


class ProductBarcode(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One barcode of a product. Unique per business, including barcodes of deactivated products."""

    __tablename__ = "product_barcodes"

    business_id: Mapped[uuid.UUID] = mapped_column(nullable=False)
    product_id: Mapped[uuid.UUID] = mapped_column(nullable=False)
    barcode: Mapped[str] = mapped_column(String(BARCODE_MAX), nullable=False)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)

    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "product_id"],
            ["products.business_id", "products.id"],
            name="fk_product_barcodes_product_id_products",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("business_id", "barcode"),
        Index("ix_product_barcodes_product_id", "product_id"),
        CheckConstraint(f"barcode ~ '{BARCODE_PATTERN}'", name="barcode_format"),
    )


class Product(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A catalog product. Prices are in the business base currency. Never hard-deleted."""

    __tablename__ = "products"

    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="RESTRICT"), nullable=False
    )
    category_id: Mapped[uuid.UUID | None] = mapped_column()
    name: Mapped[str] = mapped_column(String(PRODUCT_NAME_MAX), nullable=False)
    description: Mapped[str | None] = mapped_column(String(DESCRIPTION_MAX))
    sku: Mapped[str | None] = mapped_column(String(SKU_MAX))
    sku_normalized: Mapped[str | None] = mapped_column(String(SKU_MAX))
    unit: Mapped[str] = mapped_column(String(UNIT_MAX), nullable=False)
    purchase_price: Mapped[Decimal | None] = mapped_column(_money())
    selling_price: Mapped[Decimal] = mapped_column(_money(), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=ProductStatus.ACTIVE.value,
        server_default=ProductStatus.ACTIVE.value,
    )
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    updated_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    # Read-only: the category is changed through ``category_id``; the composite FK guarantees the
    # category belongs to the same business, so joining on the id alone is safe.
    category: Mapped[ProductCategory | None] = relationship(
        primaryjoin="Product.category_id == ProductCategory.id",
        foreign_keys=[category_id],
        viewonly=True,
        lazy="joined",
    )
    barcodes: Mapped[list[ProductBarcode]] = relationship(
        primaryjoin="Product.id == ProductBarcode.product_id",
        foreign_keys=[ProductBarcode.product_id],
        order_by=(ProductBarcode.created_at, ProductBarcode.barcode),
        lazy="selectin",
        cascade="all, delete-orphan",
    )

    __mapper_args__ = {"version_id_col": version}
    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "category_id"],
            ["product_categories.business_id", "product_categories.id"],
            name="fk_products_category_id_product_categories",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("business_id", "id"),
        Index(
            "uq_products_business_sku",
            "business_id",
            "sku_normalized",
            unique=True,
            postgresql_where=text("sku_normalized IS NOT NULL"),
        ),
        Index("ix_products_business_status_name", "business_id", "status", text("lower(name)")),
        Index("ix_products_business_category", "business_id", "category_id"),
        Index("ix_products_business_created_at", "business_id", "created_at"),
        enum_check("unit", Unit, "unit_valid"),
        enum_check("status", ProductStatus, "status_valid"),
        CheckConstraint("length(trim(name)) > 0", name="name_not_blank"),
        CheckConstraint("selling_price >= 0", name="selling_price_non_negative"),
        CheckConstraint("purchase_price IS NULL OR purchase_price >= 0", name="purchase_price_non_negative"),
    )
