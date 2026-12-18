"""How a client carries its refresh token: HttpOnly cookie (web) or JSON body (mobile / legacy web).

Rules (Module 01.1, C-1/C-2):

* The CREDENTIAL SOURCE decides the behaviour, never a header the client claims. If the refresh token came
  from the cookie, the new refresh token is only ever returned in the cookie — never in the response body —
  even if the request says ``X-Client-Type: mobile``. A request carrying both a cookie and a body token is
  refused (400 CONFLICTING_CREDENTIALS).
* Every request that reads or sets the refresh cookie must pass the CSRF checks in ``app.core.csrf``.
* Mobile clients never receive cookies and need no CSRF token; they are accepted only while
  ``FINLEDIQ_MOBILE_CLIENTS_ENABLED`` is true (N-10, pending).

Cookies: ``__Host-finlediq_rt`` (refresh token) and ``__Host-finlediq_pre`` (pre-session CSRF nonce), both
``Path=/; Secure; HttpOnly; SameSite=Strict`` with no Domain (browsers enforce this for ``__Host-``).
"""

from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Request, Response

from app.core import refresh_tokens
from app.core.config import AuthCookieMode, get_settings
from app.core.csrf import CSRF_HEADER, CsrfCheckFailedError, check_csrf_token, check_request_origin
from app.models.user import ClientType
from app.services.auth_errors import (
    ConflictingCredentialsError,
    FeatureNotAvailableError,
    UnsupportedClientTypeError,
)

REFRESH_COOKIE = "__Host-finlediq_rt"
PRE_SESSION_COOKIE = "__Host-finlediq_pre"
CLIENT_TYPE_HEADER = "X-Client-Type"
PRE_SESSION_COOKIE_MAX_AGE = 3600
_ALLOWED_GET_FETCH_SITES = frozenset({"same-origin", "same-site", "none"})


@dataclass(frozen=True, slots=True)
class RefreshCredential:
    token: str
    from_cookie: bool


@dataclass(frozen=True, slots=True)
class SignInTransport:
    client_type: ClientType
    use_cookie: bool


def cookies_in_use() -> bool:
    return get_settings().auth_cookie_mode is not AuthCookieMode.BODY


def declared_client_type(request: Request) -> ClientType:
    raw = request.headers.get(CLIENT_TYPE_HEADER, "").strip().lower()
    if raw in {"", ClientType.WEB.value}:
        return ClientType.WEB
    if raw == ClientType.MOBILE.value:
        if not get_settings().mobile_clients_enabled:
            raise FeatureNotAvailableError()
        return ClientType.MOBILE
    raise UnsupportedClientTypeError()


def sign_in_transport(request: Request) -> SignInTransport:
    """Login/register: decide whether this web client gets the cookie (CSRF-checked) or a body token."""
    client_type = declared_client_type(request)
    if client_type is ClientType.MOBILE or not cookies_in_use():
        return SignInTransport(client_type, use_cookie=False)
    mode = get_settings().auth_cookie_mode
    if mode is AuthCookieMode.BOTH and CSRF_HEADER not in request.headers:
        return SignInTransport(ClientType.WEB, use_cookie=False)  # legacy web client (transition)
    check_request_origin(request)
    parsed = refresh_tokens.parse(request.cookies.get(REFRESH_COOKIE, ""))
    check_csrf_token(
        request,
        session_id=parsed.session_id if parsed else None,
        pre_nonce=request.cookies.get(PRE_SESSION_COOKIE),
    )
    return SignInTransport(ClientType.WEB, use_cookie=True)


def refresh_credential(request: Request, body_token: str | None) -> RefreshCredential | None:
    """Refresh/logout: where the refresh token comes from. CSRF is verified for the cookie source."""
    # In body mode a cookie left over from an earlier configuration is ignored entirely (not a credential).
    cookie = request.cookies.get(REFRESH_COOKIE) if cookies_in_use() else None
    if cookie and body_token:
        raise ConflictingCredentialsError()
    if cookie:
        check_request_origin(request)
        parsed = refresh_tokens.parse(cookie)
        check_csrf_token(request, session_id=parsed.session_id if parsed else None, pre_nonce=None)
        return RefreshCredential(cookie, from_cookie=True)
    if body_token:
        client_type = declared_client_type(request)
        if client_type is ClientType.WEB and get_settings().auth_cookie_mode is AuthCookieMode.COOKIE:
            return None  # web body tokens are switched off in cookie-only mode
        return RefreshCredential(body_token, from_cookie=False)
    return None


def check_csrf_fetch(request: Request) -> None:
    """GET /auth/csrf: refuse cross-site fetches when the browser says so (Fetch Metadata)."""
    site = request.headers.get("sec-fetch-site")
    if site is not None and site not in _ALLOWED_GET_FETCH_SITES:
        raise CsrfCheckFailedError()


# ----------------------------------------------------------------------------- cookies


def _set(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="strict")


def _clear(response: Response, name: str) -> None:
    response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="strict")


def set_refresh_cookie(response: Response, token: str, expires_at: datetime) -> None:
    _set(response, REFRESH_COOKIE, token, max(0, int((expires_at - datetime.now(UTC)).total_seconds())))


def clear_refresh_cookie(response: Response) -> None:
    _clear(response, REFRESH_COOKIE)


def set_pre_session_cookie(response: Response, nonce: str) -> None:
    _set(response, PRE_SESSION_COOKIE, nonce, PRE_SESSION_COOKIE_MAX_AGE)


def clear_pre_session_cookie(response: Response) -> None:
    _clear(response, PRE_SESSION_COOKIE)


def cleared_refresh_cookie_header() -> str:
    """A Set-Cookie value that removes the refresh cookie (for error responses built by the handlers)."""
    scratch = Response()
    clear_refresh_cookie(scratch)
    return scratch.headers["set-cookie"]
