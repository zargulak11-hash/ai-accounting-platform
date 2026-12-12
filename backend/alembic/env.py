"""Alembic environment. Uses the application's model metadata; the database is always chosen explicitly.

Where the database comes from (fail closed, see ``app/core/migration_target.py``):

* Code that drives Alembic itself (the test suite) passes an open connection in
  ``config.attributes["connection"]`` or sets ``sqlalchemy.url`` on a ``Config`` it built; both are used as is.
* The ``alembic`` command line must name its target: ``-x target=finlediq`` or ``-x target=finlediq_test``.
  The name is checked against FINLEDIQ_DATABASE_URL / FINLEDIQ_TEST_DATABASE_URL before any engine is created.
  There is no fallback to the application database.
* ``-x role=finlediq_owner`` makes Alembic ``SET ROLE`` before migrating, so every object it creates is owned
  by that role (deployed databases are migrated by finlediq_migrator, which may only SET ROLE to the owner and
  inherits nothing). Required in staging/production; the only accepted value. Not applied to a connection
  passed in by code: its owner decides the role.
* Offline mode (``--sql``) never connects and needs no target.
"""

import logging
from logging.config import fileConfig

from alembic.util import CommandError
from sqlalchemy import Connection, engine_from_config, pool

from alembic import context
from app.core.driver import ensure_postgres_driver
from app.core.migration_target import (
    MigrationTargetError,
    assume_migration_role,
    configured_database_urls,
    select_migration_role,
    select_migration_target,
)
from app.models import Base

ensure_postgres_driver()

config = context.config
if config.config_file_name is not None:
    # Keep application loggers alive when migrations run in-process (tests, scripts).
    fileConfig(config.config_file_name, disable_existing_loggers=False)

logger = logging.getLogger("alembic.env")
target_metadata = Base.metadata


def _configure(connection: Connection | None = None, url: str | None = None) -> None:
    context.configure(
        connection=connection,
        url=url,
        # Offline without an explicit URL: only the dialect is needed to render SQL.
        dialect_name="postgresql" if connection is None and url is None else None,
        target_metadata=target_metadata,
        compare_type=True,
        compare_server_default=True,
        literal_binds=connection is None,
    )


def _resolve_command_line_url() -> str:
    """URL for an online command-line run, from ``-x target=...`` only. Raises before anything connects."""
    if config.get_main_option("sqlalchemy.url"):
        msg = "alembic.ini must not contain sqlalchemy.url; name the database with -x target=... instead."
        raise CommandError(msg)
    target = context.get_x_argument(as_dictionary=True).get("target")
    try:
        selected = select_migration_target(target, configured_database_urls())
    except MigrationTargetError as exc:
        raise CommandError(str(exc)) from None
    logger.info("Target database: %s (from %s)", selected.database, selected.source)
    return selected.url


def _migration_role() -> str | None:
    """``-x role=...`` checked before anything connects; required when the settings say deployed."""
    from app.core.config import get_settings  # noqa: PLC0415 - read lazily, only for online runs

    role = context.get_x_argument(as_dictionary=True).get("role")
    try:
        return select_migration_role(role, deployed=get_settings().is_deployed)
    except MigrationTargetError as exc:
        raise CommandError(str(exc)) from None


def run_migrations_offline() -> None:
    _configure(url=config.get_main_option("sqlalchemy.url") or None)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    injected = config.attributes.get("connection")
    if isinstance(injected, Connection):
        _configure(connection=injected)
        with context.begin_transaction():
            context.run_migrations()
        return
    # ``cmd_opts`` is set only by the command line; a Config built in code (tests) has none.
    if config.cmd_opts is not None or not config.get_main_option("sqlalchemy.url"):
        config.set_main_option("sqlalchemy.url", _resolve_command_line_url().replace("%", "%%"))
    role = _migration_role()
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}), prefix="sqlalchemy.", poolclass=pool.NullPool
    )
    with connectable.connect() as connection:
        if role is not None:
            assume_migration_role(connection, role)
            logger.info("Migrating as role: %s", role)
        _configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
