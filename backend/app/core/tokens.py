"""Access tokens (JWT, HS256) and opaque refresh tokens.

* Access token: short-lived JWT carrying ``sub`` (user id) and ``sid`` (session id). Sent as
  ``Authorization: Bearer <token>``. The session is re-checked on every request, so logout and password
  changes take effect immediately.
* Refresh token: random 48-byte URL-safe string; only its SHA-256 hash is stored.
"""

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings, jwt_signing_key

ALGORITHM = "HS256"
ISSUER = "finlediq"
ACCESS_TOKEN_TYPE = "access"  # noqa: S105 - token type label, not a secret


class TokenExpiredError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class AccessClaims:
    user_id: uuid.UUID
    session_id: uuid.UUID


def create_access_token(
    user_id: uuid.UUID, session_id: uuid.UUID, now: datetime | None = None
) -> tuple[str, int]:
    """Return (token, lifetime_in_seconds)."""
    issued = now or datetime.now(UTC)
    ttl = timedelta(minutes=get_settings().access_token_ttl_minutes)
    payload = {
        "iss": ISSUER,
        "sub": str(user_id),
        "sid": str(session_id),
        "type": ACCESS_TOKEN_TYPE,
        "iat": issued,
        "exp": issued + ttl,
    }
    return jwt.encode(payload, jwt_signing_key(), algorithm=ALGORITHM), int(ttl.total_seconds())


def decode_access_token(token: str) -> AccessClaims:
    try:
        payload = jwt.decode(
            token,
            jwt_signing_key(),
            algorithms=[ALGORITHM],
            issuer=ISSUER,
            options={"require": ["exp", "iat", "sub", "sid", "type"]},
        )
    except jwt.ExpiredSignatureError:
        raise TokenExpiredError from None
    except jwt.PyJWTError:
        raise InvalidTokenError from None
    if payload.get("type") != ACCESS_TOKEN_TYPE:
        raise InvalidTokenError
    try:
        return AccessClaims(user_id=uuid.UUID(payload["sub"]), session_id=uuid.UUID(payload["sid"]))
    except (ValueError, TypeError):
        raise InvalidTokenError from None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
