"""Module 01 — create companies, company_settings and company_memberships.

Revision ID: 0001_company_tables
Revises:
Create Date: 2026-11-26

Downgrade drops the three tables and therefore ALL company data. It exists for development and test
databases only; never run it against production (production data must never be removed by migrations).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0001_company_tables"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamps() -> list[sa.Column[object]]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "companies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("legal_name", sa.String(length=255), nullable=True),
        sa.Column("registration_number", sa.String(length=64), nullable=True),
        sa.Column("registration_number_normalized", sa.String(length=64), nullable=True),
        sa.Column("tax_identification_number", sa.String(length=64), nullable=True),
        sa.Column("tax_identification_number_normalized", sa.String(length=64), nullable=True),
        sa.Column("country_code", sa.CHAR(length=2), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=True),
        sa.Column("address", sa.String(length=500), nullable=True),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("website", sa.String(length=2048), nullable=True),
        sa.Column("logo_url", sa.String(length=2048), nullable=True),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deactivated_by", sa.Uuid(), nullable=True),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        *_timestamps(),
        sa.CheckConstraint("status IN ('active', 'deactivated')", name=op.f("ck_companies_status_valid")),
        sa.CheckConstraint("country_code ~ '^[A-Z]{2}$'", name=op.f("ck_companies_country_code_format")),
        sa.CheckConstraint("length(trim(name)) > 0", name=op.f("ck_companies_name_not_blank")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_companies")),
    )
    op.create_index(
        "uq_companies_country_tax_id",
        "companies",
        ["country_code", "tax_identification_number_normalized"],
        unique=True,
        postgresql_where=sa.text("tax_identification_number_normalized IS NOT NULL"),
    )
    op.create_index(
        "uq_companies_country_registration_number",
        "companies",
        ["country_code", "registration_number_normalized"],
        unique=True,
        postgresql_where=sa.text("registration_number_normalized IS NOT NULL"),
    )
    op.create_index("ix_companies_status", "companies", ["status"])
    op.create_index("ix_companies_name_lower", "companies", [sa.text("lower(name)")])

    op.create_table(
        "company_settings",
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("base_currency", sa.CHAR(length=3), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("language", sa.String(length=8), nullable=False),
        sa.Column("date_format", sa.String(length=16), nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "base_currency ~ '^[A-Z]{3}$'", name=op.f("ck_company_settings_base_currency_format")
        ),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name=op.f("fk_company_settings_company_id_companies"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("company_id", name=op.f("pk_company_settings")),
    )

    op.create_table(
        "company_memberships",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "role IN ('owner', 'admin', 'member')", name=op.f("ck_company_memberships_role_valid")
        ),
        sa.CheckConstraint(
            "status IN ('active', 'deactivated')", name=op.f("ck_company_memberships_status_valid")
        ),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name=op.f("fk_company_memberships_company_id_companies"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_company_memberships")),
        sa.UniqueConstraint("company_id", "user_id", name=op.f("uq_company_memberships_company_id_user_id")),
    )
    op.create_index("ix_company_memberships_user_id", "company_memberships", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_company_memberships_user_id", table_name="company_memberships")
    op.drop_table("company_memberships")
    op.drop_table("company_settings")
    op.drop_index("ix_companies_name_lower", table_name="companies")
    op.drop_index("ix_companies_status", table_name="companies")
    op.drop_index("uq_companies_country_registration_number", table_name="companies")
    op.drop_index("uq_companies_country_tax_id", table_name="companies")
    op.drop_table("companies")
