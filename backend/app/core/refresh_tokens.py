"""Refresh-token format and MAC (Module 01.1, design N-1).

Format: ``v<key_version>.<session_id hex>.<generation>.<mac>``

* ``mac = base64url(HMAC-SHA-256(K_refresh[key_version], "rt1|<session_id>|<generation>|" + family_seed))``
* ``family_seed`` is 32 random bytes stored on the session row; the server key is never stored in the
  database, so database read access alone cannot forge a token.
* The token of a given generation is deterministic. That makes a concurrent or retried refresh idempotent:
  within the grace window the server can hand out the *same* current token again.
* The MAC is verified BEFORE any row lock is taken, so forged tokens naming a real session cannot make
  requests queue on that session's row.
* ``refresh_token_hash`` / ``previous_refresh_token_hash`` keep SHA-256 of the issued strings, so code from
  before this migration still accepts these tokens after a downgrade.

Tokens issued before Module 01.1 (opaque random strings, no dots) are "legacy" and are handled by hash lookup.
"""

import base64
import hashlib
import hmac
import re
import secrets
import uuid
from dataclasses import dataclass
from functools import lru_cache

from app.core.config import get_settings, refresh_master_key
from app.core.keys import derive_key

FAMILY_SEED_BYTES = 32
_MAC_CHARS = 43  # base64url of 32 bytes without padding
_TOKEN = re.compile(r"^v(\d{1,4})\.([0-9a-f]{32})\.(\d{1,9})\.([A-Za-z0-9_-]{43})$")
_PURPOSE = "refresh-mac-v1"


@dataclass(frozen=True, slots=True)
class ParsedRefreshToken:
    key_version: int
    session_id: uuid.UUID
    generation: int
    mac: str


@dataclass(frozen=True, slots=True)
class RefreshKeyring:
    current_version: int
    keys: dict[int, bytes]

    def current_key(self) -> bytes:
        return self.keys[self.current_version]


@lru_cache
def keyring() -> RefreshKeyring:
    settings = get_settings()
    keys = {settings.refresh_token_key_version: derive_key(refresh_master_key(), _PURPOSE)}
    previous = settings.refresh_token_previous_secret
    if previous is not None and settings.refresh_token_previous_key_version is not None:
        keys[settings.refresh_token_previous_key_version] = derive_key(
            previous.get_secret_value().encode(), _PURPOSE
        )
    return RefreshKeyring(current_version=settings.refresh_token_key_version, keys=keys)


def new_family_seed() -> bytes:
    return secrets.token_bytes(FAMILY_SEED_BYTES)


def _mac(key: bytes, session_id: uuid.UUID, generation: int, seed: bytes) -> str:
    message = f"rt1|{session_id.hex}|{generation}|".encode() + seed
    digest = hmac.new(key, message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def issue(session_id: uuid.UUID, generation: int, seed: bytes) -> str:
    """The (deterministic) token for this session generation, signed with the current key."""
    ring = keyring()
    mac = _mac(ring.current_key(), session_id, generation, seed)
    return f"v{ring.current_version}.{session_id.hex}.{generation}.{mac}"


def parse(token: str) -> ParsedRefreshToken | None:
    """Structure only (no MAC check). None for anything that is not a v-format token."""
    match = _TOKEN.fullmatch(token)
    if match is None:
        return None
    return ParsedRefreshToken(
        key_version=int(match.group(1)),
        session_id=uuid.UUID(hex=match.group(2)),
        generation=int(match.group(3)),
        mac=match.group(4),
    )


def verify(parsed: ParsedRefreshToken, seed: bytes) -> bool:
    """Constant-time MAC check with the key named in the token (current or previous key only)."""
    key = keyring().keys.get(parsed.key_version)
    if key is None or len(parsed.mac) != _MAC_CHARS:
        return False
    expected = _mac(key, parsed.session_id, parsed.generation, seed)
    return hmac.compare_digest(expected, parsed.mac)


def looks_like_legacy(token: str) -> bool:
    """Opaque pre-01.1 tokens are 64 URL-safe characters without dots."""
    return "." not in token


def sha256_hex(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
