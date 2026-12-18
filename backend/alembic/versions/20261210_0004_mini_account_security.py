"""FINLEDIQ Mini Module 01.1 — account security: sessions, recovery, rate limits, append-only audit log.

Revision ID: 0004_mini_account_security
Revises: 0003_mini_products_barcodes
Create Date: 2026-12-10

Data safety:
* Strictly additive in upgrade(): new nullable/defaulted columns on ``auth_sessions`` and four new tables.
  No existing row is rewritten. Existing sessions keep working: their opaque refresh tokens are converted to
  the new format on their next refresh.
* ``lock_timeout`` makes the ``ALTER TABLE auth_sessions`` fail fast instead of queueing behind traffic.
* ``audit_events`` is append-only: row-level UPDATE/DELETE and TRUNCATE are refused by triggers for every
  role, including the table owner. The only deletion path is ``audit_purge_before(cutoff)`` (SECURITY
  DEFINER, pinned ``search_path``, EXECUTE revoked from PUBLIC) and it refuses anything younger than 3 years.
* Privileges: when the roles ``finlediq_app`` and ``finlediq_maintenance`` exist, they get exactly the grants
  below (the app role gets INSERT only on ``audit_events``). In staging/production the migration FAILS if the
  roles are missing, so the protection cannot be skipped silently. Locally and in tests (single owner role)
  the grant step is skipped. Offline SQL (``--sql``) contains a DO block that grants or fails, so it is meant
  for provisioned (staging/production) databases.

Downgrade (development/test databases only — production rolls back by restoring a backup and rolling
forward, then revoking all sessions):
* Refuses while ``audit_events`` has rows, unless run with ``-x force_audit_drop=1``.
* Drops the new session columns. Refresh tokens issued after the upgrade stay valid for the pre-0004 code,
  because ``refresh_token_hash`` always holds SHA-256 of the issued token string.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import context, op

revision: str = "0004_mini_account_security"
down_revision: str | None = "0003_mini_products_barcodes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP_ROLE = "finlediq_app"
MAINTENANCE_ROLE = "finlediq_maintenance"
AUDIT_MIN_RETENTION = "3 years"  # N-5/M-8: changing it requires a new, reviewed migration

APP_READ_WRITE_TABLES = (
    "users",
    "auth_sessions",
    "businesses",
    "business_settings",
    "business_members",
    "product_categories",
    "products",
    "product_barcodes",
    "password_recovery_challenges",
    "password_reset_tokens",
    "rate_limit_buckets",
)

_BLOCK_FUNCTION = """
CREATE FUNCTION audit_events_block_changes() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('finlediq.audit_purge', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'audit_events is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$
"""

_PURGE_FUNCTION = f"""
CREATE FUNCTION audit_purge_before(cutoff timestamptz) RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    deleted bigint;
BEGIN
    IF cutoff IS NULL OR cutoff > now() - interval '{AUDIT_MIN_RETENTION}' THEN
        RAISE EXCEPTION 'audit events younger than {AUDIT_MIN_RETENTION} cannot be purged'
            USING ERRCODE = 'check_violation';
    END IF;
    PERFORM set_config('finlediq.audit_purge', 'on', true);
    DELETE FROM public.audit_events WHERE occurred_at < cutoff;
    GET DIAGNOSTICS deleted = ROW_COUNT;
    PERFORM set_config('finlediq.audit_purge', 'off', true);
    RETURN deleted;
END;
$$
"""  # noqa: S608 - only a module constant is interpolated (no external input)


def _is_deployed() -> bool:
    from app.core.config import get_settings  # noqa: PLC0415 - read lazily, only when the migration runs

    return get_settings().is_deployed


def _roles_present() -> bool:
    bind = op.get_bind()
    found = bind.execute(
        sa.text("SELECT count(*) FROM pg_roles WHERE rolname IN (:app, :maintenance)"),
        {"app": APP_ROLE, "maintenance": MAINTENANCE_ROLE},
    ).scalar_one()
    return int(found) == 2  # noqa: PLR2004


def _grant_statements() -> list[str]:
    tables = ", ".join(APP_READ_WRITE_TABLES)
    return [
        f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}, {MAINTENANCE_ROLE}",
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON {tables} TO {APP_ROLE}",
        f"REVOKE ALL ON audit_events FROM {APP_ROLE}",
        f"GRANT INSERT ON audit_events TO {APP_ROLE}",
        f"GRANT EXECUTE ON FUNCTION audit_purge_before(timestamptz) TO {MAINTENANCE_ROLE}",
    ]


def _grant_privileges() -> None:
    if context.is_offline_mode():
        # Offline SQL (--sql): the script itself checks for the roles and fails if they are missing.
        body = ";\n        ".join(_grant_statements())
        op.execute(
            f"""DO $$
BEGIN
    IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('{APP_ROLE}', '{MAINTENANCE_ROLE}')) = 2 THEN
        {body};
    ELSE
        RAISE EXCEPTION 'roles {APP_ROLE} and {MAINTENANCE_ROLE} must exist';
    END IF;
END $$"""  # noqa: S608 - only module constants are interpolated
        )
        return
    if not _roles_present():
        if _is_deployed():
            msg = (
                f"Database roles {APP_ROLE!r} and {MAINTENANCE_ROLE!r} must exist before migrating a deployed "
                "database (see backend/scripts/provision_db_roles.sql)."
            )
            raise RuntimeError(msg)
        return
    for statement in _grant_statements():
        op.execute(statement)


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")

    # ----------------------------------------------------------------- auth_sessions (additive)
    op.add_column(
        "auth_sessions",
        sa.Column("refresh_generation", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column("auth_sessions", sa.Column("family_seed", sa.LargeBinary(), nullable=True))
    op.add_column("auth_sessions", sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "auth_sessions",
        sa.Column("client_type", sa.String(length=16), server_default="web", nullable=False),
    )
    op.add_column("auth_sessions", sa.Column("device_label", sa.String(length=60), nullable=True))
    op.add_column("auth_sessions", sa.Column("last_ip_address", sa.String(length=45), nullable=True))
    op.create_check_constraint(
        op.f("ck_auth_sessions_client_type_valid"), "auth_sessions", "client_type IN ('web', 'mobile')"
    )
    op.create_check_constraint(
        op.f("ck_auth_sessions_refresh_generation_non_negative"), "auth_sessions", "refresh_generation >= 0"
    )
    op.create_check_constraint(
        op.f("ck_auth_sessions_family_seed_length"),
        "auth_sessions",
        "family_seed IS NULL OR octet_length(family_seed) = 32",
    )
    op.create_index(
        "ix_auth_sessions_user_id_active",
        "auth_sessions",
        ["user_id"],
        postgresql_where=sa.text("revoked_at IS NULL"),
    )

    # ----------------------------------------------------------------- password recovery
    op.create_table(
        "password_recovery_challenges",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("phone_hash", sa.CHAR(length=64), nullable=False),
        sa.Column("code_hash", sa.CHAR(length=64), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_ip", sa.String(length=45), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "attempts >= 0", name=op.f("ck_password_recovery_challenges_attempts_non_negative")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_password_recovery_challenges_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_password_recovery_challenges")),
    )
    op.create_index(
        "ix_password_recovery_challenges_phone_hash_created_at",
        "password_recovery_challenges",
        ["phone_hash", "created_at"],
    )
    op.create_index("ix_password_recovery_challenges_user_id", "password_recovery_challenges", ["user_id"])

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.CHAR(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_password_reset_tokens_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_password_reset_tokens")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_password_reset_tokens_token_hash")),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])

    # ----------------------------------------------------------------- rate limits
    op.create_table(
        "rate_limit_buckets",
        sa.Column("key", sa.String(length=96), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("count >= 0", name=op.f("ck_rate_limit_buckets_count_non_negative")),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_rate_limit_buckets")),
    )
    op.create_index("ix_rate_limit_buckets_expires_at", "rate_limit_buckets", ["expires_at"])

    # ----------------------------------------------------------------- audit log (append-only)
    op.create_table(
        "audit_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("business_id", sa.Uuid(), nullable=True),
        sa.Column(
            "changed_fields",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("ip_masked", sa.String(length=45), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_events")),
    )
    op.create_index("ix_audit_events_occurred_at", "audit_events", ["occurred_at"])
    op.create_index("ix_audit_events_business_id_occurred_at", "audit_events", ["business_id", "occurred_at"])
    op.create_index(
        "ix_audit_events_actor_user_id_occurred_at", "audit_events", ["actor_user_id", "occurred_at"]
    )
    op.execute(_BLOCK_FUNCTION)
    op.execute(
        "CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events"
        " FOR EACH ROW EXECUTE FUNCTION audit_events_block_changes()"
    )
    op.execute(
        "CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events"
        " FOR EACH STATEMENT EXECUTE FUNCTION audit_events_block_changes()"
    )
    op.execute(_PURGE_FUNCTION)
    op.execute("REVOKE ALL ON FUNCTION audit_purge_before(timestamptz) FROM PUBLIC")
    op.execute("REVOKE ALL ON FUNCTION audit_events_block_changes() FROM PUBLIC")

    _grant_privileges()


def _force_audit_drop() -> bool:
    if context.config.attributes.get("force_audit_drop") is True:
        return True
    return context.get_x_argument(as_dictionary=True).get("force_audit_drop") == "1"


def downgrade() -> None:
    offline = context.is_offline_mode()
    if offline:
        if not _force_audit_drop():
            op.execute(
                "DO $$ BEGIN IF EXISTS (SELECT 1 FROM audit_events) THEN "
                "RAISE EXCEPTION 'Refusing to drop audit_events: it holds rows'; END IF; END $$"
            )
    else:
        rows = op.get_bind().execute(sa.text("SELECT count(*) FROM audit_events")).scalar_one()
        if int(rows) > 0 and not _force_audit_drop():
            msg = (
                f"Refusing to drop audit_events: it holds {rows} row(s). Downgrades are for development/test "
                "databases only; re-run with -x force_audit_drop=1 to discard the audit history."
            )
            raise RuntimeError(msg)

    if not offline and _roles_present():
        older_tables = ", ".join(APP_READ_WRITE_TABLES[:8])  # tables that existed before 0004
        op.execute(f"REVOKE SELECT, INSERT, UPDATE, DELETE ON {older_tables} FROM {APP_ROLE}")
    op.execute("DROP FUNCTION audit_purge_before(timestamptz)")
    op.execute("DROP TRIGGER audit_events_no_truncate ON audit_events")
    op.execute("DROP TRIGGER audit_events_append_only ON audit_events")
    op.execute("DROP FUNCTION audit_events_block_changes()")
    op.drop_index("ix_audit_events_actor_user_id_occurred_at", table_name="audit_events")
    op.drop_index("ix_audit_events_business_id_occurred_at", table_name="audit_events")
    op.drop_index("ix_audit_events_occurred_at", table_name="audit_events")
    op.drop_table("audit_events")

    op.drop_index("ix_rate_limit_buckets_expires_at", table_name="rate_limit_buckets")
    op.drop_table("rate_limit_buckets")
    op.drop_index("ix_password_reset_tokens_user_id", table_name="password_reset_tokens")
    op.drop_table("password_reset_tokens")
    op.drop_index("ix_password_recovery_challenges_user_id", table_name="password_recovery_challenges")
    op.drop_index(
        "ix_password_recovery_challenges_phone_hash_created_at", table_name="password_recovery_challenges"
    )
    op.drop_table("password_recovery_challenges")

    op.drop_index("ix_auth_sessions_user_id_active", table_name="auth_sessions")
    op.drop_constraint(op.f("ck_auth_sessions_family_seed_length"), "auth_sessions", type_="check")
    op.drop_constraint(
        op.f("ck_auth_sessions_refresh_generation_non_negative"), "auth_sessions", type_="check"
    )
    op.drop_constraint(op.f("ck_auth_sessions_client_type_valid"), "auth_sessions", type_="check")
    for column in (
        "last_ip_address",
        "device_label",
        "client_type",
        "rotated_at",
        "family_seed",
        "refresh_generation",
    ):
        op.drop_column("auth_sessions", column)
