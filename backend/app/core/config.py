"""Environment-based application configuration.

All settings are read from environment variables (prefix ``FINLEDIQ_``) or a local ``.env`` file.
Never commit real secrets; see ``backend/.env.example``.

Secure defaults: the environment defaults to ``production``, which REQUIRES an explicit database URL
and a strong JWT secret. Local development must opt in with ``FINLEDIQ_ENVIRONMENT=local``.
"""

import logging
import secrets
from enum import StrEnum
from functools import lru_cache

from pydantic import Field, PostgresDsn, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("finlediq.config")

MIN_JWT_SECRET_LENGTH = 32


class Environment(StrEnum):
    LOCAL = "local"
    TEST = "test"
    STAGING = "staging"
    PRODUCTION = "production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="FINLEDIQ_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "FINLEDIQ Mini API"
    environment: Environment = Environment.PRODUCTION
    database_url: PostgresDsn | None = Field(
        default=None, description="SQLAlchemy URL using the psycopg (v3) driver."
    )
    database_echo: bool = False
    log_level: str = "INFO"

    # Allowed CORS origins for the frontend (JSON list in env).
    cors_origins: list[str] = Field(default_factory=list)

    # Authentication
    jwt_secret: SecretStr | None = Field(default=None, description="HS256 signing key, >= 32 chars.")
    access_token_ttl_minutes: int = Field(default=15, ge=1, le=60)
    refresh_token_ttl_days: int = Field(default=30, ge=1, le=90)
    login_max_failed_attempts: int = Field(default=5, ge=1, le=20)
    login_lockout_minutes: int = Field(default=15, ge=1, le=1440)

    @property
    def is_deployed(self) -> bool:
        return self.environment in (Environment.STAGING, Environment.PRODUCTION)

    @model_validator(mode="after")
    def _require_secrets_when_deployed(self) -> "Settings":
        if not self.is_deployed:
            return self
        if self.database_url is None:
            msg = "FINLEDIQ_DATABASE_URL is required in staging/production."
            raise ValueError(msg)
        secret = self.jwt_secret.get_secret_value() if self.jwt_secret else ""
        if len(secret) < MIN_JWT_SECRET_LENGTH:
            msg = f"FINLEDIQ_JWT_SECRET must have at least {MIN_JWT_SECRET_LENGTH} characters when deployed."
            raise ValueError(msg)
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def jwt_signing_key() -> str:
    """The configured JWT secret, or (local/test only) a random per-process key.

    A random key means tokens stop working after a restart, which is acceptable for local development
    and makes a forgotten secret impossible to exploit.
    """
    settings = get_settings()
    if settings.jwt_secret is not None:
        return settings.jwt_secret.get_secret_value()
    logger.warning("FINLEDIQ_JWT_SECRET is not set; using a random key (tokens reset on restart).")
    return secrets.token_urlsafe(48)
