"""Alembic environment. Uses the application's settings and model metadata."""

from logging.config import fileConfig

from sqlalchemy import Connection, engine_from_config, pool

from alembic import context
from app.core.database import database_url
from app.core.driver import ensure_postgres_driver
from app.models import Base

ensure_postgres_driver()

config = context.config
if config.config_file_name is not None:
    # Keep application loggers alive when migrations run in-process (tests, scripts).
    fileConfig(config.config_file_name, disable_existing_loggers=False)

# An explicit URL (e.g. set by tests via config.set_main_option) wins over application settings.
if not config.get_main_option("sqlalchemy.url"):
    config.set_main_option("sqlalchemy.url", database_url().replace("%", "%%"))

target_metadata = Base.metadata


def _configure(connection: Connection | None = None, url: str | None = None) -> None:
    context.configure(
        connection=connection,
        url=url,
        target_metadata=target_metadata,
        compare_type=True,
        compare_server_default=True,
        literal_binds=connection is None,
    )


def run_migrations_offline() -> None:
    _configure(url=config.get_main_option("sqlalchemy.url"))
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = config.attributes.get("connection") or engine_from_config(
        config.get_section(config.config_ini_section, {}), prefix="sqlalchemy.", poolclass=pool.NullPool
    )
    if isinstance(connectable, Connection):
        _configure(connection=connectable)
        with context.begin_transaction():
            context.run_migrations()
        return
    with connectable.connect() as connection:
        _configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
