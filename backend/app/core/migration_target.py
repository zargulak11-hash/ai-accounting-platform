"""Explicit database target for online Alembic commands (fail closed).

A plain ``alembic upgrade head`` must never pick a database by itself. Every Alembic command that connects
names its target, and the name is checked against the database names of the configured URLs:

    python -m alembic -x target=finlediq current
    python -m alembic -x target=finlediq_test check

``select_migration_target`` is pure (no I/O, no connection) so every refusal is unit-tested. Error messages
name only environment variables and allowed targets: never a URL, password or the raw ``target`` value (a
mistyped value could itself be a URL with credentials).
"""

from collections.abc import Mapping
from dataclasses import dataclass, field

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import make_url
from sqlalchemy.exc import ArgumentError

DATABASE_URL_ENV = "FINLEDIQ_DATABASE_URL"
TEST_DATABASE_URL_ENV = "FINLEDIQ_TEST_DATABASE_URL"

DEVELOPMENT_DATABASE = "finlediq"
TEST_DATABASE = "finlediq_test"
ALLOWED_TARGETS: tuple[str, ...] = (DEVELOPMENT_DATABASE, TEST_DATABASE)

_USAGE = "Use: python -m alembic -x target=<" + "|".join(ALLOWED_TARGETS) + "> <command>."


class MigrationTargetError(Exception):
    """The Alembic target is missing, unknown, unconfigured or ambiguous. The message is safe to print."""


@dataclass(frozen=True)
class MigrationTarget:
    database: str
    source: str
    """Environment variable the URL came from."""
    url: str = field(repr=False)
    """The configured URL, unchanged (credentials included): pass it to Alembic, never print it."""


def select_migration_target(target: str | None, configured: Mapping[str, str | None]) -> MigrationTarget:
    """Return the one configured URL whose database name equals ``target``; refuse anything else.

    ``configured`` maps an environment variable name to its URL; ``None`` or ``""`` means "not configured".
    """
    if target is None:
        raise MigrationTargetError(f"No Alembic target given. {_USAGE}")
    if not target.strip():
        raise MigrationTargetError(f"The Alembic target is empty. {_USAGE}")
    if target not in ALLOWED_TARGETS:
        raise MigrationTargetError(f"Unknown Alembic target. {_USAGE}")

    candidates = [
        MigrationTarget(database=_database_name(source, url), source=source, url=url)
        for source, url in configured.items()
        if url
    ]
    if len({c.database for c in candidates}) != len(candidates):
        sources = " and ".join(c.source for c in candidates)
        raise MigrationTargetError(f"{sources} name the same database; refusing an ambiguous target.")

    matches = [c for c in candidates if c.database == target]
    if not matches:
        sources = " or ".join(configured) or "any configured URL"
        raise MigrationTargetError(f"Target '{target}' is not the database configured in {sources}.")
    return matches[0]


def _database_name(source: str, url: str) -> str:
    try:
        parsed = make_url(url)
    except (ArgumentError, ValueError):
        # ``from None``: SQLAlchemy's own message contains the full URL, including the password.
        raise MigrationTargetError(f"{source} is not a valid database URL.") from None
    if parsed.get_backend_name() != "postgresql":
        raise MigrationTargetError(f"{source} is not a PostgreSQL URL.")
    if not parsed.database:
        raise MigrationTargetError(f"{source} has no database name.")
    return parsed.database


class _MigrationUrlSettings(BaseSettings):
    """The same variables the application and the test suite read (environment wins over ``.env``)."""

    model_config = SettingsConfigDict(
        env_prefix="FINLEDIQ_", env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )
    database_url: SecretStr | None = None
    test_database_url: SecretStr | None = None


def configured_database_urls() -> dict[str, str | None]:
    """Read both configured URLs unvalidated; ``select_migration_target`` validates them."""
    settings = _MigrationUrlSettings()
    return {
        DATABASE_URL_ENV: settings.database_url.get_secret_value() if settings.database_url else None,
        TEST_DATABASE_URL_ENV: (
            settings.test_database_url.get_secret_value() if settings.test_database_url else None
        ),
    }
