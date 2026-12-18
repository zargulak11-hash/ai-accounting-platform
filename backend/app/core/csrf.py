"""CSRF protection for cookie-authenticated requests (Module 01.1, design N-2).

Applied only when the browser's refresh COOKIE is read or set (web clients). Layers, all required:

1. ``SameSite=Strict`` + ``__Host-`` cookie (set in ``app.api.auth_transport``).
2. ``Origin`` must be exactly one of ``FINLEDIQ_WEB_ORIGINS``.
3. Fetch Metadata: if ``Sec-Fetch-Site`` is sent it must be ``same-origin`` or ``same-site``.
4. ``Content-Type: application/json`` (no simple-form submissions).
5. ``X-CSRF-Token`` = HMAC bound either to the session (from the refresh cookie) or to the pre-session
   cookie nonce (``GET /auth/csrf``). A cross-site page cannot read either value.
"""

import hashlib
import hmac
import secrets
import uuid

from fastapi import Request

from app.core.config import get_settings
from app.core.errors import PermissionDeniedError
from app.core.keys import KeyPurpose, purpose_key

CSRF_HEADER = "X-CSRF-Token"
_ALLOWED_FETCH_SITES = frozenset({"same-origin", "same-site"})


class CsrfCheckFailedError(PermissionDeniedError):
    code = "CSRF_CHECK_FAILED"
    message = "The request could not be verified. Reload the page and try again."


def _token(kind: str, binding: str) -> str:
    return hmac.new(purpose_key(KeyPurpose.CSRF), f"{kind}|{binding}".encode(), hashlib.sha256).hexdigest()


def session_csrf_token(session_id: uuid.UUID) -> str:
    """Valid for the whole session (does not change on refresh, so other tabs keep working)."""
    return _token("sess", session_id.hex)


def new_pre_session_nonce() -> str:
    return secrets.token_urlsafe(32)


def pre_session_csrf_token(nonce: str) -> str:
    return _token("pre", nonce)


def check_request_origin(request: Request) -> None:
    """Layers 2-4. Raises ``CsrfCheckFailedError``."""
    origin = request.headers.get("origin")
    if origin is None or origin not in get_settings().web_origins:
        raise CsrfCheckFailedError()
    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site is not None and fetch_site not in _ALLOWED_FETCH_SITES:
        raise CsrfCheckFailedError()
    content_type = request.headers.get("content-type", "")
    if content_type.split(";", 1)[0].strip().lower() != "application/json":
        raise CsrfCheckFailedError()


def check_csrf_token(request: Request, *, session_id: uuid.UUID | None, pre_nonce: str | None) -> None:
    """Layer 5: the header must match the session-bound or the pre-session token. Constant-time compare."""
    presented = request.headers.get(CSRF_HEADER, "")
    candidates = []
    if session_id is not None:
        candidates.append(session_csrf_token(session_id))
    if pre_nonce:
        candidates.append(pre_session_csrf_token(pre_nonce))
    if not presented or not any(hmac.compare_digest(presented, c) for c in candidates):
        raise CsrfCheckFailedError()
