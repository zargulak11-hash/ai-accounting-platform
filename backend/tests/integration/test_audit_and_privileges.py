"""Append-only audit log, PostgreSQL privileges/function hardening and migration 0004 safety (Module 01.1)."""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, create_engine, event, text
from sqlalchemy.exc import DBAPIError, ProgrammingError
from sqlalchemy.orm import Session

from alembic import command
from app.core.audit import AuditEvent, DatabaseAuditRecorder
from app.core.database import get_db
from app.core.db_privileges import (
    application_role_problems,
    privileged_role_paths,
    privileged_roles,
    role_membership_problems,
    role_memberships,
    role_problems,
)
from app.core.migration_target import assume_migration_role
from app.core.refresh_tokens import sha256_hex
from app.models.security import AuditEventRecord
from app.schemas.auth import RegisterRequest
from app.services.auth_service import AuthService, ClientInfo
from tests.conftest import TEST_JWT_SECRET, InMemoryAuditRecorder, SettingsEnv, alembic_config
from tests.factories import random_phone

pytestmark = pytest.mark.db

HEAD = "0004_mini_account_security"
BEFORE = "0003_mini_products_barcodes"


def _insert_event(session: Session, occurred_at: datetime | None = None) -> uuid.UUID:
    event_id = uuid.uuid4()
    session.execute(
        text(
            "INSERT INTO audit_events (id, occurred_at, action, entity_type, entity_id)"
            " VALUES (:id, :at, 'test.event', 'test', gen_random_uuid())"
        ),
        {"id": event_id, "at": occurred_at or datetime.now(UTC)},
    )
    return event_id


class TestAuditRecorder:
    def test_rows_hold_field_names_only(self, db_session: Session) -> None:
        recorder = DatabaseAuditRecorder(db_session, request_id="req-1", ip_masked="203.0.113.x")
        entity = uuid.uuid4()
        recorder.record(
            AuditEvent(
                action="user.password_changed",
                entity_type="user",
                entity_id=entity,
                actor_user_id=entity,
                business_id=None,
                changes={"password": {"old": "secret-old", "new": "secret-new"}},
            )
        )
        row = db_session.query(AuditEventRecord).filter_by(entity_id=entity).one()
        assert row.changed_fields == ["password"]
        assert (row.request_id, row.ip_masked) == ("req-1", "203.0.113.x")
        assert "secret" not in str(row.__dict__)

    def test_api_writes_persistent_audit_rows(self, db_session: Session) -> None:
        from app.main import create_app  # noqa: PLC0415

        app = create_app()
        app.dependency_overrides[get_db] = lambda: db_session  # real audit recorder (not overridden)
        with TestClient(app) as client:
            phone = random_phone()
            response = client.post(
                "/api/v1/auth/register",
                json={"phone": phone, "password": "Strong-pass-1", "full_name": "Audit Me"},
                headers={"X-Request-ID": "audit-test-1"},
            )
            assert response.status_code == 201
        row = db_session.query(AuditEventRecord).filter_by(request_id="audit-test-1").one()
        assert row.action == "user.registered"
        assert row.ip_masked == "testclient"


class TestAppendOnly:
    @pytest.mark.parametrize(
        "statement",
        [
            "UPDATE audit_events SET action = 'tampered' WHERE id = :id",
            "DELETE FROM audit_events WHERE id = :id",
            "TRUNCATE audit_events",
        ],
    )
    def test_changes_are_refused_even_for_the_owner(self, db_session: Session, statement: str) -> None:
        event_id = _insert_event(db_session)
        with pytest.raises(DBAPIError, match="append-only"), db_session.begin_nested():
            db_session.execute(text(statement), {"id": event_id})

    def test_purge_refuses_recent_cutoffs_and_removes_old_rows(self, db_session: Session) -> None:
        old = _insert_event(db_session, datetime.now(UTC) - timedelta(days=4 * 365))
        recent = _insert_event(db_session)
        with pytest.raises(DBAPIError, match="cannot be purged"), db_session.begin_nested():
            db_session.execute(text("SELECT audit_purge_before(now() - interval '1 year')"))
        deleted: int = db_session.execute(
            text("SELECT audit_purge_before(now() - interval '3 years' - interval '1 day')")
        ).scalar_one()
        assert deleted >= 1
        remaining: set[uuid.UUID] = set(db_session.execute(text("SELECT id FROM audit_events")).scalars())
        assert old not in remaining
        assert recent in remaining
        # The purge switch does not leak out of the function call.
        with pytest.raises(DBAPIError, match="append-only"), db_session.begin_nested():
            db_session.execute(text("DELETE FROM audit_events WHERE id = :id"), {"id": recent})


class TestFunctionHardening:
    def test_purge_function_is_hardened(self, db_session: Session) -> None:
        """SEC-27: SECURITY DEFINER with a pinned search_path; PUBLIC cannot execute it."""
        row = db_session.execute(
            text(
                "SELECT p.prosecdef, p.proconfig,"
                " has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute"
                " FROM pg_proc p WHERE p.proname = 'audit_purge_before'"
            )
        ).one()
        assert row.prosecdef is True
        assert row.proconfig == ["search_path=pg_catalog, pg_temp"]
        assert row.public_can_execute is False

    def test_trigger_function_has_pinned_search_path(self, db_session: Session) -> None:
        config: list[str] = db_session.execute(
            text("SELECT proconfig FROM pg_proc WHERE proname = 'audit_events_block_changes'")
        ).scalar_one()
        assert config == ["search_path=pg_catalog, pg_temp"]

    def test_startup_check_detects_an_owner_role(self, engine: Engine) -> None:
        """SEC-28 (app side): the test login owns the tables, which the deployed check refuses."""
        with engine.connect() as connection:
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
            problems = application_role_problems(connection)
        assert f"database role {login} owns audit_events" in problems
        # The test login owns the database, so it may also create objects in schema public.
        assert f"database role {login} can CREATE objects in schema public" in problems


class TestRoleMembershipCheck:
    """The catalog side of the membership check, read-only against the real server (no role is created;
    the path logic itself is unit-tested on synthetic graphs in tests/unit/test_role_membership_paths.py)."""

    def test_privileged_roles_are_classified(self, engine: Engine) -> None:
        with engine.connect() as connection:
            login: str = connection.execute(text("SELECT current_user")).scalar_one()
            superusers: set[str] = set(
                connection.execute(text("SELECT rolname FROM pg_roles WHERE rolsuper")).scalars()
            )
            privileged = privileged_roles(connection)
        assert {"owns audit_events", "owns the database"} <= set(privileged[login])
        assert "can grant privileges on audit_events" in privileged[login]  # owners hold every grant option
        for superuser in superusers:
            assert "is a superuser" in privileged[superuser]
        # Predefined role that can write every table: reaching it would be as bad as owning the table.
        assert "can UPDATE/DELETE/TRUNCATE/TRIGGER audit_events" in privileged["pg_write_all_data"]
        assert "pg_monitor" not in privileged
        assert "pg_read_all_data" not in privileged  # reads only; SELECT on audit is not privileged here

    def test_real_membership_edges_are_read(self, engine: Engine) -> None:
        with engine.connect() as connection:
            edges = role_memberships(connection)
            privileged = privileged_roles(connection)
        assert ("pg_monitor", "pg_read_all_stats") in edges  # exists on every PostgreSQL 10+ server
        assert privileged_role_paths("pg_monitor", edges, privileged) == []

    def test_roles_are_evaluated_by_name_not_by_who_asks(self, engine: Engine) -> None:
        """The test login is NOT the application role: checking a named role must not depend on the login.
        Regression: the check used to evaluate current_user, so tests could only check the test login."""
        with engine.connect() as connection:
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
            assert f"database role {login} owns audit_events" in role_problems(connection, login)
            # A built-in role with no rights on the audit log is clean, although the asking login is not.
            assert role_problems(connection, "pg_monitor") == []
            # A built-in role that can write every table is refused by name too.
            assert "database role pg_write_all_data can UPDATE audit_events" in role_problems(
                connection, "pg_write_all_data"
            )


def _role_exists(connection: Connection, role: str) -> bool:
    return bool(connection.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": role}).first())


def _sqlstate(error: DBAPIError) -> str | None:
    """SQLSTATE of a database error: language-independent (server messages may be localized)."""
    return getattr(error.orig, "sqlstate", None)


def _denied(connection: Connection, statement: str) -> None:
    """The statement fails with insufficient_privilege (42501): 'permission denied' or 'must be owner'."""
    with pytest.raises(ProgrammingError) as info, connection.begin_nested():
        connection.execute(text(statement))
    assert _sqlstate(info.value) == "42501", statement


@contextmanager
def _as_role(engine: Engine, role: str) -> Iterator[Connection]:
    """A connection switched to ``role`` for one transaction that is always rolled back.

    Skips only when the role does not exist on this server (provisioning not done). If the role exists but
    the test login cannot switch to it, the test FAILS: that is a provisioning error, not a missing setup.
    """
    with engine.connect() as connection:
        if not _role_exists(connection, role):
            pytest.skip(f"database role {role} is not provisioned on this server")
        can_switch: bool = connection.execute(
            text("SELECT pg_has_role(current_user, :r, 'SET')"), {"r": role}
        ).scalar_one()
        assert can_switch, f"the test login may not SET ROLE {role}: see scripts/provision_test_db_roles.sql"
        # The checks above auto-began a transaction (SQLAlchemy 2 "autobegin"); end it before starting the
        # explicit one, or begin() raises InvalidRequestError.
        connection.rollback()
        transaction = connection.begin()
        try:
            connection.execute(text(f'SET LOCAL ROLE "{role}"'))
            yield connection
        finally:
            transaction.rollback()


class TestRoleSwitchHelper:
    """Regression for the helper itself, runnable without provisioning (switches to the login's own role)."""

    def test_switches_inside_one_transaction_that_is_rolled_back(self, engine: Engine) -> None:
        marker = uuid.uuid4()
        with engine.connect() as probe:
            login: str = probe.execute(text("SELECT session_user")).scalar_one()
        with _as_role(engine, login) as connection:
            assert connection.in_transaction()
            assert connection.execute(text("SELECT current_user")).scalar_one() == login
            connection.execute(
                text(
                    "INSERT INTO audit_events (id, occurred_at, action, entity_type, entity_id)"
                    " VALUES (:id, now(), 'x', 'x', gen_random_uuid())"
                ),
                {"id": marker},
            )
        with engine.connect() as probe:
            found = probe.execute(text("SELECT 1 FROM audit_events WHERE id = :id"), {"id": marker}).first()
        assert found is None  # the helper's transaction was rolled back, SET LOCAL ROLE with it


_INSERT_AUDIT = (
    "INSERT INTO audit_events (id, occurred_at, action, entity_type, entity_id)"
    " VALUES (gen_random_uuid(), now(), 'x', 'x', gen_random_uuid())"
)


class TestProvisionedRoles:
    """Run only where the infrastructure roles exist (they are cluster-wide; the test login cannot create
    them). Elsewhere these tests are skipped and reported as not executed: role enforcement is then NOT
    verified. Procedure: backend README section 4a and scripts/provision_test_db_roles.sql."""

    def test_app_role_cannot_modify_or_read_audit(self, engine: Engine) -> None:
        with _as_role(engine, "finlediq_app") as connection:
            connection.execute(text(_INSERT_AUDIT))
            for statement in (
                "UPDATE audit_events SET action = 'y'",
                "DELETE FROM audit_events",
                "TRUNCATE audit_events",
                "SELECT count(*) FROM audit_events",
                "SELECT audit_purge_before(now() - interval '5 years')",
            ):
                _denied(connection, statement)

    def test_app_role_has_business_dml_but_no_ddl(self, engine: Engine) -> None:
        with _as_role(engine, "finlediq_app") as connection:
            connection.execute(text("SELECT count(*) FROM users"))
            connection.execute(text("UPDATE rate_limit_buckets SET count = count WHERE false"))
            _denied(connection, "CREATE TABLE public.role_probe (id int)")
            _denied(connection, "ALTER TABLE users ADD COLUMN role_probe int")
            _denied(connection, "DROP TABLE product_barcodes")

    def test_startup_check_accepts_the_app_role(self, engine: Engine) -> None:
        """The real application role, evaluated exactly (by name): no own rights, no membership path."""
        with _as_role(engine, "finlediq_app") as connection:
            assert role_problems(connection, "finlediq_app") == []

    def test_startup_check_still_refuses_the_test_login_behind_set_role(self, engine: Engine) -> None:
        """Regression: running AS finlediq_app through SET ROLE is not enough. The login could RESET ROLE,
        and it can reach finlediq_maintenance, so the startup check must refuse this connection."""
        with _as_role(engine, "finlediq_app") as connection:
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
            problems = application_role_problems(connection)
        assert f"database role {login} owns audit_events" in problems
        assert any(
            p.startswith(f"database role {login} can reach role finlediq_maintenance") for p in problems
        )
        assert not any(p.startswith("database role finlediq_app") for p in problems)

    def test_test_login_path_to_maintenance_is_detected(self, engine: Engine) -> None:
        """The provisioned SET membership is a real edge in the catalog, and the checker reports it."""
        with engine.connect() as connection:
            if not _role_exists(connection, "finlediq_maintenance"):
                pytest.skip("database role finlediq_maintenance is not provisioned on this server")
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
            problems = role_membership_problems(connection, login)
        assert problems == [
            f"database role {login} can reach role finlediq_maintenance through role membership "
            f"({login} -> finlediq_maintenance), which can execute audit_purge_before()"
        ]  # finlediq_app is reachable too, but it is not privileged: it is not listed

    def test_maintenance_role_can_only_purge(self, engine: Engine) -> None:
        with _as_role(engine, "finlediq_maintenance") as connection:
            purged: int = connection.execute(
                text("SELECT audit_purge_before(now() - interval '10 years')")
            ).scalar_one()
            assert purged >= 0
            for statement in (
                _INSERT_AUDIT,
                "SELECT count(*) FROM audit_events",
                "DELETE FROM audit_events",
                "SELECT count(*) FROM users",
            ):
                _denied(connection, statement)

    def test_test_login_does_not_inherit_the_roles(self, engine: Engine) -> None:
        """SET-only membership: the test login keeps its own privileges and gains none from the roles."""
        with engine.connect() as connection:
            for role in ("finlediq_app", "finlediq_maintenance"):
                if not _role_exists(connection, role):
                    pytest.skip(f"database role {role} is not provisioned on this server")
                inherits: bool = connection.execute(
                    text("SELECT pg_has_role(current_user, :r, 'USAGE')"), {"r": role}
                ).scalar_one()
                assert inherits is False, f"the test login inherits {role}; grant it WITH INHERIT FALSE"


class TestMigrationRoleSwitch:
    """``-x role=...``: Alembic's SET ROLE. Exercised with the login's own role and with a missing role, so no
    role has to be created; the role allowlist itself is unit-tested (tests/unit/test_migration_target.py)."""

    def test_switches_and_keeps_the_role_for_the_connection(self, engine: Engine) -> None:
        with engine.connect() as connection:
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
            assume_migration_role(connection, login)
            assert not connection.in_transaction()  # committed: Alembic starts its own transaction
            assert connection.execute(text("SELECT current_user")).scalar_one() == login

    def test_missing_role_fails_before_any_migration(self, engine: Engine) -> None:
        missing = f"finlediq_no_such_role_{uuid.uuid4().hex[:8]}"
        with engine.connect() as connection, pytest.raises(DBAPIError) as info:
            assume_migration_role(connection, missing)
        assert _sqlstate(info.value) == "22023"  # invalid_parameter_value: role does not exist


_PRODUCTION_LIKE_REFRESH_SECRET = "production-like-refresh-secret-for-test-only-123"


class TestStartupRoleGuard:
    """``verify_database_role`` wired into the real application start (lifespan), against finlediq_test."""

    @pytest.fixture
    def deployed(
        self, settings_env: SettingsEnv, database_url: str, engine: Engine, monkeypatch: pytest.MonkeyPatch
    ) -> Engine:
        settings_env(
            environment="production",
            database_url=database_url,
            jwt_secret=TEST_JWT_SECRET,
            refresh_token_secret=_PRODUCTION_LIKE_REFRESH_SECRET,
        )
        monkeypatch.setattr("app.main.get_engine", lambda: engine)  # the test engine, not a cached one
        return engine

    def test_deployed_app_refuses_to_start_as_the_owner_login(self, deployed: Engine) -> None:
        from app.main import create_app  # noqa: PLC0415 - after the deployed settings are applied

        with deployed.connect() as connection:
            login: str = connection.execute(text("SELECT session_user")).scalar_one()
        app = create_app()
        with pytest.raises(RuntimeError, match="Unsafe database role for the API") as info, TestClient(app):
            pass  # pragma: no cover - startup fails before the block runs
        assert f"database role {login} owns audit_events" in str(info.value)

    def test_deployed_app_refuses_a_login_that_only_set_role_to_the_app_role(
        self, deployed: Engine, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Connections that SET ROLE finlediq_app but log in as the owner must still be refused."""
        from app.main import create_app  # noqa: PLC0415

        with deployed.connect() as connection:
            if not _role_exists(connection, "finlediq_app"):
                pytest.skip("database role finlediq_app is not provisioned on this server")
        switching = create_engine(deployed.url)
        event.listen(switching, "connect", lambda dbapi, _record: _set_role(dbapi, "finlediq_app"))
        monkeypatch.setattr("app.main.get_engine", lambda: switching)
        try:
            with (
                pytest.raises(RuntimeError, match="can reach role finlediq_maintenance"),
                TestClient(create_app()),
            ):
                pass  # pragma: no cover
        finally:
            switching.dispose()

    def test_deployed_app_starts_when_no_problem_is_found(
        self, deployed: Engine, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from app.main import create_app  # noqa: PLC0415

        monkeypatch.setattr("app.main.application_role_problems", lambda _connection: [])
        with TestClient(create_app()) as client:
            assert client.get("/health").status_code == 200

    def test_local_start_only_warns(
        self, engine: Engine, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
    ) -> None:
        from app.main import verify_database_role  # noqa: PLC0415

        monkeypatch.setattr("app.main.get_engine", lambda: engine)
        with caplog.at_level("WARNING", logger="finlediq.app"):
            verify_database_role()  # the test environment is not deployed: no exception
        assert "owns audit_events" in caplog.text


def _set_role(dbapi_connection: Any, role: str) -> None:
    with dbapi_connection.cursor() as cursor:
        cursor.execute(f'SET ROLE "{role}"')
    dbapi_connection.commit()


@pytest.fixture
def migration_connection(engine: Engine) -> Iterator[Connection]:
    """One outer transaction, always rolled back (PostgreSQL DDL is transactional): DB stays at head."""
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            yield connection
        finally:
            transaction.rollback()
    with engine.connect() as connection:
        assert MigrationContext.configure(connection).get_current_revision() == HEAD


class TestMigration0004:
    def test_downgrade_refuses_to_drop_audit_history(
        self, migration_connection: Connection, database_url: str
    ) -> None:
        _insert_event(Session(bind=migration_connection))
        cfg = alembic_config(database_url)
        cfg.attributes["connection"] = migration_connection
        with pytest.raises(RuntimeError, match="Refusing to drop audit_events"):
            command.downgrade(cfg, BEFORE)

    def test_forced_downgrade_keeps_new_tokens_valid_for_old_code(
        self, migration_connection: Connection, database_url: str
    ) -> None:
        """SEC-29 / S-6: a token issued after the upgrade is found by the pre-0004 lookup after downgrade."""
        session = Session(bind=migration_connection, join_transaction_mode="create_savepoint")
        result = AuthService(session, InMemoryAuditRecorder()).register(
            RegisterRequest(phone=random_phone(), password="Strong-pass-1", full_name="Down Grade"),
            ClientInfo(ip_address="198.51.100.1"),
        )
        _insert_event(session)
        session.flush()
        cfg = alembic_config(database_url)
        cfg.attributes["connection"] = migration_connection
        cfg.attributes["force_audit_drop"] = True
        command.downgrade(cfg, BEFORE)
        found: uuid.UUID = migration_connection.execute(
            text("SELECT user_id FROM auth_sessions WHERE refresh_token_hash = :h"),
            {"h": sha256_hex(result.tokens.refresh_token)},
        ).scalar_one()
        assert found == result.user.id
        tables: set[str] = set(
            migration_connection.execute(
                text("SELECT tablename FROM pg_tables WHERE schemaname='public'")
            ).scalars()
        )
        assert tables.isdisjoint({"audit_events", "rate_limit_buckets", "password_reset_tokens"})
        command.upgrade(cfg, "head")

    def test_deployed_migration_fails_without_roles(
        self, migration_connection: Connection, database_url: str, settings_env: SettingsEnv
    ) -> None:
        """SEC-28 (migration side): the grant step cannot be skipped silently in staging/production."""
        if _role_exists(migration_connection, "finlediq_app") and _role_exists(
            migration_connection, "finlediq_maintenance"
        ):
            pytest.skip("roles are provisioned here; the missing-role path cannot be exercised")
        settings_env(
            environment="production",
            database_url=database_url,
            jwt_secret=TEST_JWT_SECRET,
            refresh_token_secret="production-like-refresh-secret-for-test-only-123",
        )
        cfg = alembic_config(database_url)
        cfg.attributes["connection"] = migration_connection
        command.downgrade(cfg, BEFORE)
        with pytest.raises(RuntimeError, match="must exist before migrating a deployed database"):
            command.upgrade(cfg, "head")
