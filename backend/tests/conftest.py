"""Shared pytest fixtures.

Database tests need a dedicated PostgreSQL database whose name ends with ``_test``:

    FINLEDIQ_TEST_DATABASE_URL=postgresql+psycopg://USER:PASSWORD@localhost:5432/finlediq_test

(environment variable or ``backend/.env``). The schema is built with the real Alembic migrations;
every test runs inside a transaction that is rolled back afterwards. Authentication is NOT mocked:
API tests sign in through the real endpoints and send real Bearer tokens.
"""

import os
from collections.abc import Iterator

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import Engine, create_engine, make_url
from sqlalchemy.orm import Session

from alembic import command
from app.core.audit import AuditEvent, get_audit_recorder
from app.core.config import get_settings, jwt_signing_key
from app.core.database import get_db
from app.core.driver import ensure_postgres_driver

TEST_JWT_SECRET = "test-only-secret-key-that-is-long-enough-1234567890"


def pytest_configure(config: pytest.Config) -> None:
    """Force test configuration (env vars win over backend/.env) before any setting is read."""
    os.environ["FINLEDIQ_ENVIRONMENT"] = "test"
    os.environ["FINLEDIQ_JWT_SECRET"] = TEST_JWT_SECRET
    ensure_postgres_driver()
    get_settings.cache_clear()
    jwt_signing_key.cache_clear()


class _TestDatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="FINLEDIQ_", env_file=".env", extra="ignore")
    test_database_url: str | None = Field(default=None)


class InMemoryAuditRecorder:
    def __init__(self) -> None:
        self.events: list[AuditEvent] = []

    def record(self, event: AuditEvent) -> None:
        self.events.append(event)

    def actions(self) -> list[str]:
        return [e.action for e in self.events]


# ----------------------------------------------------------------------------- database


def _test_database_url() -> str:
    url = _TestDatabaseSettings().test_database_url
    if not url:
        pytest.fail(
            "FINLEDIQ_TEST_DATABASE_URL is not set. Database tests need a PostgreSQL database whose "
            "name ends with '_test' (see backend/README.md).",
            pytrace=False,
        )
    database = make_url(url).database or ""
    if not database.endswith("_test"):
        pytest.fail(
            f"Refusing to run tests against database '{database}': its name must end with '_test' "
            "because tests drop and recreate the schema.",
            pytrace=False,
        )
    return url


def alembic_config(url: str) -> Config:
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    return cfg


@pytest.fixture(scope="session")
def database_url() -> str:
    return _test_database_url()


@pytest.fixture(scope="session")
def engine(database_url: str) -> Iterator[Engine]:
    cfg = alembic_config(database_url)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    eng = create_engine(database_url)
    yield eng
    eng.dispose()


@pytest.fixture
def db_session(engine: Engine) -> Iterator[Session]:
    """Session bound to an outer transaction that is always rolled back.

    ``join_transaction_mode="create_savepoint"`` makes service-level commit()/rollback() operate on a
    SAVEPOINT, so application code runs unchanged while the test leaves no data behind.
    """
    connection = engine.connect()
    outer = connection.begin()
    session = Session(
        bind=connection, join_transaction_mode="create_savepoint", autoflush=False, expire_on_commit=False
    )
    try:
        yield session
    finally:
        session.close()
        outer.rollback()
        connection.close()


# ----------------------------------------------------------------------------- application


@pytest.fixture
def audit() -> InMemoryAuditRecorder:
    return InMemoryAuditRecorder()


@pytest.fixture
def client(db_session: Session, audit: InMemoryAuditRecorder) -> Iterator[TestClient]:
    from app.main import create_app  # noqa: PLC0415 - import after test configuration is applied

    app = create_app()
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_audit_recorder] = lambda: audit
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
