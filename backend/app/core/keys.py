"""Purpose-separated keys derived from the refresh-token master secret (Module 01.1).

One configured secret (``FINLEDIQ_REFRESH_TOKEN_SECRET``) feeds several independent keys, so a value computed
for one purpose (e.g. a CSRF token) can never be replayed as another (e.g. a refresh-token MAC).
"""

import hashlib
import hmac
from enum import StrEnum

from app.core.config import refresh_master_key


class KeyPurpose(StrEnum):
    CSRF = "csrf-v1"
    RECOVERY_CODE = "recovery-code-v1"
    PHONE_LOOKUP = "phone-lookup-v1"  # pseudonymous phone/IP keys for rate limits and recovery lookups


def derive_key(master: bytes, purpose: str) -> bytes:
    return hmac.new(master, b"finlediq|" + purpose.encode(), hashlib.sha256).digest()


def purpose_key(purpose: KeyPurpose) -> bytes:
    return derive_key(refresh_master_key(), purpose.value)


def keyed_hash(purpose: KeyPurpose, value: str) -> str:
    """HMAC-SHA-256 hex of ``value`` under the key for ``purpose`` (64 chars)."""
    return hmac.new(purpose_key(purpose), value.encode(), hashlib.sha256).hexdigest()
