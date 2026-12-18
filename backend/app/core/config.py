"""Environment-based application configuration.

All settings are read from environment variables (prefix ``FINLEDIQ_``) or a local ``.env`` file.
Never commit real secrets; see ``backend/.env.example``.

Secure defaults: the environment defaults to ``production``, which REQUIRES an explicit database URL
and a strong JWT secret. Local development must opt in with ``FINLEDIQ_ENVIRONMENT=local``.
"""

import ipaddress
import logging
import secrets
from enum import StrEnum
from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import Field, PostgresDsn, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("finlediq.config")

MIN_JWT_SECRET_LENGTH = 32
MIN_REFRESH_SECRET_LENGTH = 32


class Environment(StrEnum):
    LOCAL = "local"
    TEST = "test"
    STAGING = "staging"
    PRODUCTION = "production"


class AuthCookieMode(StrEnum):
    """How WEB clients carry the refresh token (Module 01.1, decision D-03 — pending Madina/PO).

    * ``body``   — today's behaviour: refresh token in JSON bodies only; no cookie, no CSRF token.
    * ``both``   — transition: a web client that sends ``X-CSRF-Token`` on sign-in gets the HttpOnly cookie
                   (and no refresh token in the body); a client that does not keeps the body token.
    * ``cookie`` — web clients use the HttpOnly cookie only; body refresh tokens from web clients are refused.

    Mobile clients (``X-Client-Type: mobile``) always use body tokens and are controlled separately by
    ``mobile_clients_enabled``.
    """

    BODY = "body"
    BOTH = "both"
    COOKIE = "cookie"


class SmsProvider(StrEnum):
    """SMS delivery for password recovery (decision D-06). No real provider is integrated yet."""

    DISABLED = "disabled"
    FAKE = "fake"  # in-memory outbox for local development and tests; refused when deployed


def _origin_problem(value: str) -> str | None:
    parts = urlsplit(value)
    if value == "*" or "*" in value:
        return "wildcards are not allowed"
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        return "must be scheme://host[:port]"
    if parts.path not in {"", "/"} or parts.query or parts.fragment or parts.username or parts.password:
        return "must be an origin only (no path, query, fragment or credentials)"
    if value.endswith("/"):
        return "must not end with '/'"
    return None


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

    # Allowed CORS origins for the frontend (JSON list in env). Exact origins only; never "*".
    cors_origins: list[str] = Field(default_factory=list)
    # Origins of the React web app that may use the refresh cookie (checked against Origin on every
    # cookie-authenticated request). Required when auth_cookie_mode is not "body". The Official Website
    # must NOT be listed here.
    web_origins: list[str] = Field(default_factory=list)
    # Reverse proxies whose X-Forwarded-For is trusted (IPs or CIDRs). Empty: use the socket peer address.
    trusted_proxies: list[str] = Field(default_factory=list)
    # OpenAPI /docs, /redoc and /openapi.json. Default: on locally/in tests, off when deployed.
    expose_api_docs: bool | None = None

    # Authentication
    jwt_secret: SecretStr | None = Field(default=None, description="HS256 signing key, >= 32 chars.")
    access_token_ttl_minutes: int = Field(default=15, ge=1, le=60)
    refresh_token_ttl_days: int = Field(default=30, ge=1, le=90)  # absolute session lifetime (D-02)
    session_idle_timeout_days: int = Field(default=14, ge=1, le=90)  # idle session lifetime (D-02)
    login_max_failed_attempts: int = Field(default=5, ge=1, le=20)
    login_lockout_minutes: int = Field(default=15, ge=1, le=1440)

    # Refresh tokens (N-1): v<key>.<session>.<generation>.<mac>. Separate key from the JWT key; the previous
    # key stays valid during a rotation so nobody is signed out.
    refresh_token_secret: SecretStr | None = None
    refresh_token_key_version: int = Field(default=1, ge=1, le=9999)
    refresh_token_previous_secret: SecretStr | None = None
    refresh_token_previous_key_version: int | None = Field(default=None, ge=1, le=9999)
    refresh_reuse_grace_seconds: int = Field(default=10, ge=0, le=60)

    # Client transport (D-03, N-10)
    auth_cookie_mode: AuthCookieMode = AuthCookieMode.BODY
    mobile_clients_enabled: bool = False

    # Seller/staff sign-in (Directive §13, D-04). True keeps today's behaviour until D-04 is signed.
    staff_accounts_enabled: bool = True

    # Password recovery (D-06)
    sms_provider: SmsProvider = SmsProvider.DISABLED

    @property
    def is_deployed(self) -> bool:
        return self.environment in (Environment.STAGING, Environment.PRODUCTION)

    @property
    def api_docs_enabled(self) -> bool:
        return (not self.is_deployed) if self.expose_api_docs is None else self.expose_api_docs

    @field_validator("cors_origins", "web_origins")
    @classmethod
    def _exact_origins(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            problem = _origin_problem(origin)
            if problem is not None:
                msg = f"Invalid origin {origin!r}: {problem}."
                raise ValueError(msg)
        return origins

    @field_validator("trusted_proxies")
    @classmethod
    def _valid_networks(cls, proxies: list[str]) -> list[str]:
        for proxy in proxies:
            try:
                ipaddress.ip_network(proxy, strict=False)
            except ValueError:
                msg = f"Invalid trusted proxy {proxy!r}: expected an IP address or CIDR."
                raise ValueError(msg) from None
        return proxies

    @model_validator(mode="after")
    def _check_transport(self) -> "Settings":
        if self.auth_cookie_mode is not AuthCookieMode.BODY and not self.web_origins:
            msg = "FINLEDIQ_WEB_ORIGINS is required when FINLEDIQ_AUTH_COOKIE_MODE is 'both' or 'cookie'."
            raise ValueError(msg)
        if (self.refresh_token_previous_secret is None) != (self.refresh_token_previous_key_version is None):
            msg = "Set both FINLEDIQ_REFRESH_TOKEN_PREVIOUS_SECRET and ..._PREVIOUS_KEY_VERSION, or neither."
            raise ValueError(msg)
        if self.refresh_token_previous_key_version == self.refresh_token_key_version:
            msg = "The previous refresh-token key version must differ from the current one."
            raise ValueError(msg)
        return self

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
        refresh = self.refresh_token_secret.get_secret_value() if self.refresh_token_secret else ""
        if len(refresh) < MIN_REFRESH_SECRET_LENGTH:
            msg = (
                f"FINLEDIQ_REFRESH_TOKEN_SECRET must have at least {MIN_REFRESH_SECRET_LENGTH} characters "
                "when deployed."
            )
            raise ValueError(msg)
        if refresh == secret:
            msg = "FINLEDIQ_REFRESH_TOKEN_SECRET must differ from FINLEDIQ_JWT_SECRET."
            raise ValueError(msg)
        if self.sms_provider is SmsProvider.FAKE:
            msg = "FINLEDIQ_SMS_PROVIDER=fake is for local development and tests only."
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


@lru_cache
def refresh_master_key() -> bytes:
    """Master secret for refresh-token MACs and the keys derived from it (CSRF, recovery, rate limits).

    Local/test without FINLEDIQ_REFRESH_TOKEN_SECRET: a random per-process key (sessions reset on restart).
    Deployed environments must configure it (validated in ``Settings``).
    """
    settings = get_settings()
    if settings.refresh_token_secret is not None:
        return settings.refresh_token_secret.get_secret_value().encode()
    logger.warning(
        "FINLEDIQ_REFRESH_TOKEN_SECRET is not set; using a random key (sessions reset on restart)."
    )
    return secrets.token_bytes(48)
