"""FINLEDIQ Mini Module 01 — users, auth sessions, and company → business rename.

Revision ID: 0002_mini_business_access
Revises: 0001_company_tables
Create Date: 2026-11-26

Why a rename instead of a new design: revision 0001 (old "Company Management") is preserved unchanged.
FINLEDIQ Mini calls the tenant a *business*, so this revision renames the three tables, their columns,
constraints and indexes, adds real user accounts, and links memberships/creators to ``users``.

Data safety:
* No table or column is dropped in upgrade(); only renames and additions.
* Adding foreign keys to ``users`` and the new role CHECK (owner/seller) FAILS — without changing data —
  if a database already contains company rows from revision 0001 (none is known to exist: 0001 was never
  applied outside test databases). In that case stop and migrate those rows explicitly.
* downgrade() drops ``users`` and ``auth_sessions`` (all accounts and sessions). Development/test only.
  Seller memberships become ``member`` (0001 has no seller role). Upgrading such a database to 0002 again
  fails on those rows, like any other 0001 data (see above).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_mini_business_access"
down_revision: str | None = "0001_company_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (old table, new table, {old constraint: new constraint}, {old index: new index})
_RENAMES = [
    (
        "companies",
        "businesses",
        {
            "pk_companies": "pk_businesses",
            "ck_companies_status_valid": "ck_businesses_status_valid",
            "ck_companies_country_code_format": "ck_businesses_country_code_format",
            "ck_companies_name_not_blank": "ck_businesses_name_not_blank",
        },
        {
            "uq_companies_country_tax_id": "uq_businesses_country_tax_id",
            "uq_companies_country_registration_number": "uq_businesses_country_registration_number",
            "ix_companies_status": "ix_businesses_status",
            "ix_companies_name_lower": "ix_businesses_name_lower",
        },
    ),
    (
        "company_settings",
        "business_settings",
        {
            "pk_company_settings": "pk_business_settings",
            "ck_company_settings_base_currency_format": "ck_business_settings_base_currency_format",
            "fk_company_settings_company_id_companies": "fk_business_settings_business_id_businesses",
        },
        {},
    ),
    (
        "company_memberships",
        "business_members",
        {
            "pk_company_memberships": "pk_business_members",
            "ck_company_memberships_status_valid": "ck_business_members_status_valid",
            "fk_company_memberships_company_id_companies": "fk_business_members_business_id_businesses",
            "uq_company_memberships_company_id_user_id": "uq_business_members_business_id_user_id",
        },
        {"ix_company_memberships_user_id": "ix_business_members_user_id"},
    ),
]
_TENANT_COLUMN_TABLES = {"company_settings": "business_settings", "company_memberships": "business_members"}


def _rename_all(reverse: bool) -> None:
    for old_table, new_table, constraints, indexes in _RENAMES:
        src, dst = (new_table, old_table) if reverse else (old_table, new_table)
        op.rename_table(src, dst)
        for old, new in constraints.items():
            a, b = (new, old) if reverse else (old, new)
            op.execute(f"ALTER TABLE {dst} RENAME CONSTRAINT {a} TO {b}")
        for old, new in indexes.items():
            a, b = (new, old) if reverse else (old, new)
            op.execute(f"ALTER INDEX {a} RENAME TO {b}")
    for old_table, new_table in _TENANT_COLUMN_TABLES.items():
        if reverse:
            op.alter_column(old_table, "business_id", new_column_name="company_id")
        else:
            op.alter_column(new_table, "company_id", new_column_name="business_id")


def _timestamps() -> list[sa.Column[object]]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("phone", sa.String(length=16), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("preferred_language", sa.String(length=8), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column(
            "password_changed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("must_change_password", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("failed_login_attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(r"phone ~ '^\+[1-9][0-9]{7,14}$'", name=op.f("ck_users_phone_e164")),
        sa.CheckConstraint("length(trim(full_name)) > 0", name=op.f("ck_users_full_name_not_blank")),
        sa.CheckConstraint(
            "failed_login_attempts >= 0", name=op.f("ck_users_failed_login_attempts_non_negative")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("phone", name=op.f("uq_users_phone")),
    )
    op.create_table(
        "auth_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("refresh_token_hash", sa.CHAR(length=64), nullable=False),
        sa.Column("previous_refresh_token_hash", sa.CHAR(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoke_reason", sa.String(length=32), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column("ip_address", sa.String(length=45), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_auth_sessions_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_sessions")),
        sa.UniqueConstraint("refresh_token_hash", name=op.f("uq_auth_sessions_refresh_token_hash")),
    )
    op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])
    op.create_index(
        "ix_auth_sessions_previous_refresh_token_hash", "auth_sessions", ["previous_refresh_token_hash"]
    )

    _rename_all(reverse=False)

    op.create_foreign_key(
        op.f("fk_businesses_created_by_users"),
        "businesses",
        "users",
        ["created_by"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_foreign_key(
        op.f("fk_businesses_deactivated_by_users"),
        "businesses",
        "users",
        ["deactivated_by"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.drop_constraint(op.f("ck_company_memberships_role_valid"), "business_members", type_="check")
    op.create_check_constraint(
        op.f("ck_business_members_role_valid"), "business_members", "role IN ('owner', 'seller')"
    )
    op.create_foreign_key(
        op.f("fk_business_members_user_id_users"),
        "business_members",
        "users",
        ["user_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index(
        "uq_business_members_one_owner",
        "business_members",
        ["business_id"],
        unique=True,
        postgresql_where=sa.text("role = 'owner'"),
    )


def downgrade() -> None:
    op.drop_index("uq_business_members_one_owner", table_name="business_members")
    op.drop_constraint(op.f("fk_business_members_user_id_users"), "business_members", type_="foreignkey")
    op.drop_constraint(op.f("ck_business_members_role_valid"), "business_members", type_="check")
    # Revision 0001 has no 'seller' role; its non-owner staff role is 'member'. Map before restoring the
    # 0001 check, otherwise any seller row makes the (fully validated) constraint fail.
    op.execute("UPDATE business_members SET role = 'member' WHERE role = 'seller'")
    op.create_check_constraint(
        op.f("ck_company_memberships_role_valid"), "business_members", "role IN ('owner', 'admin', 'member')"
    )
    op.drop_constraint(op.f("fk_businesses_deactivated_by_users"), "businesses", type_="foreignkey")
    op.drop_constraint(op.f("fk_businesses_created_by_users"), "businesses", type_="foreignkey")

    _rename_all(reverse=True)

    op.drop_index("ix_auth_sessions_previous_refresh_token_hash", table_name="auth_sessions")
    op.drop_index("ix_auth_sessions_user_id", table_name="auth_sessions")
    op.drop_table("auth_sessions")
    op.drop_table("users")
