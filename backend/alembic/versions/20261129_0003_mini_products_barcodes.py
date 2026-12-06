"""FINLEDIQ Mini Module 02 — product categories, products and product barcodes.

Revision ID: 0003_mini_products_barcodes
Revises: 0002_mini_business_access
Create Date: 2026-11-29

Data safety:
* upgrade() only creates three new tables; no Module 01 table is changed and no data is migrated.
* Money columns are NUMERIC(19,4) (never floating point).
* Composite foreign keys (business_id, ...) make cross-business references impossible at the DB level;
  UNIQUE (business_id, id) on products is also the FK target for later modules (stock, sales).
* downgrade() drops the three tables (all catalog data). Development/test databases only.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003_mini_products_barcodes"
down_revision: str | None = "0002_mini_business_access"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_UNITS = "'pcs', 'pack', 'box', 'kg', 'g', 'l', 'ml', 'm'"
_STATUSES = "'active', 'deactivated'"


def _timestamps() -> list[sa.Column[object]]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "product_categories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("name_normalized", sa.String(length=100), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(f"status IN ({_STATUSES})", name=op.f("ck_product_categories_status_valid")),
        sa.CheckConstraint("length(trim(name)) > 0", name=op.f("ck_product_categories_name_not_blank")),
        sa.ForeignKeyConstraint(
            ["business_id"],
            ["businesses.id"],
            name=op.f("fk_product_categories_business_id_businesses"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_categories")),
        sa.UniqueConstraint(
            "business_id", "name_normalized", name=op.f("uq_product_categories_business_id_name_normalized")
        ),
        sa.UniqueConstraint("business_id", "id", name=op.f("uq_product_categories_business_id_id")),
    )

    op.create_table(
        "products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.String(length=2000), nullable=True),
        sa.Column("sku", sa.String(length=64), nullable=True),
        sa.Column("sku_normalized", sa.String(length=64), nullable=True),
        sa.Column("unit", sa.String(length=16), nullable=False),
        sa.Column("purchase_price", sa.Numeric(precision=19, scale=4), nullable=True),
        sa.Column("selling_price", sa.Numeric(precision=19, scale=4), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(f"unit IN ({_UNITS})", name=op.f("ck_products_unit_valid")),
        sa.CheckConstraint(f"status IN ({_STATUSES})", name=op.f("ck_products_status_valid")),
        sa.CheckConstraint("length(trim(name)) > 0", name=op.f("ck_products_name_not_blank")),
        sa.CheckConstraint("selling_price >= 0", name=op.f("ck_products_selling_price_non_negative")),
        sa.CheckConstraint(
            "purchase_price IS NULL OR purchase_price >= 0",
            name=op.f("ck_products_purchase_price_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["business_id"],
            ["businesses.id"],
            name=op.f("fk_products_business_id_businesses"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["business_id", "category_id"],
            ["product_categories.business_id", "product_categories.id"],
            name="fk_products_category_id_product_categories",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_products_created_by_users"), ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"], ["users.id"], name=op.f("fk_products_updated_by_users"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_products")),
        sa.UniqueConstraint("business_id", "id", name=op.f("uq_products_business_id_id")),
    )
    op.create_index(
        "uq_products_business_sku",
        "products",
        ["business_id", "sku_normalized"],
        unique=True,
        postgresql_where=sa.text("sku_normalized IS NOT NULL"),
    )
    op.create_index(
        "ix_products_business_status_name", "products", ["business_id", "status", sa.text("lower(name)")]
    )
    op.create_index("ix_products_business_category", "products", ["business_id", "category_id"])
    op.create_index("ix_products_business_created_at", "products", ["business_id", "created_at"])

    op.create_table(
        "product_barcodes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("barcode", sa.String(length=64), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint("barcode ~ '^[!-~]{1,64}$'", name=op.f("ck_product_barcodes_barcode_format")),
        sa.ForeignKeyConstraint(
            ["business_id", "product_id"],
            ["products.business_id", "products.id"],
            name="fk_product_barcodes_product_id_products",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_product_barcodes_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_barcodes")),
        sa.UniqueConstraint("business_id", "barcode", name=op.f("uq_product_barcodes_business_id_barcode")),
    )
    op.create_index("ix_product_barcodes_product_id", "product_barcodes", ["product_id"])


def downgrade() -> None:
    op.drop_index("ix_product_barcodes_product_id", table_name="product_barcodes")
    op.drop_table("product_barcodes")
    op.drop_index("ix_products_business_created_at", table_name="products")
    op.drop_index("ix_products_business_category", table_name="products")
    op.drop_index("ix_products_business_status_name", table_name="products")
    op.drop_index("uq_products_business_sku", table_name="products")
    op.drop_table("products")
    op.drop_table("product_categories")
