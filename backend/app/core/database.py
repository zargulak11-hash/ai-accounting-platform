"""Database engine and session management (synchronous SQLAlchemy 2.x + psycopg 3).

Transactions are controlled by the service layer: repositories never commit.
"""

from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.driver import ensure_postgres_driver


def database_url() -> str:
    url = get_settings().database_url
    if url is None:
        msg = "FINLEDIQ_DATABASE_URL is not configured (see backend/.env.example)."
        raise RuntimeError(msg)
    return str(url)


@lru_cache
def get_engine() -> Engine:
    ensure_postgres_driver()
    return create_engine(database_url(), echo=get_settings().database_echo, pool_pre_ping=True)


@lru_cache
def get_session_factory() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request, always closed; rolled back on error."""
    session = get_session_factory()()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
