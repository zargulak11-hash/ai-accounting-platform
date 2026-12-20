"""Authentication endpoints (/api/v1/auth) and the signed-in user (/api/v1/me).

Module 01.1 adds: refresh cookie + CSRF (web), device sessions, password recovery. See
``app.api.auth_transport`` for how the refresh-token source (cookie or body) is decided.
"""

import dataclasses
import uuid

from fastapi import APIRouter, BackgroundTasks, Request, Response, status

from app.api import auth_transport as transport
from app.api.deps import (
    AccountServiceDep,
    AuthServiceDep,
    Client,
    CurrentPrincipal,
    PrincipalAllowingPasswordChange,
    RecoveryServiceDep,
    Sms,
)
from app.api.v1 import presenters as present
from app.core.csrf import new_pre_session_nonce, pre_session_csrf_token, session_csrf_token
from app.core.sms import deliver
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    CsrfResponse,
    LoginRequest,
    LogoutRequest,
    MeResponse,
    RecoveryRequest,
    RecoveryRequestedResponse,
    RecoveryResetRequest,
    RecoveryVerifyRequest,
    RefreshRequest,
    RegisterRequest,
    ResetTokenResponse,
    RevokedSessionsResponse,
    SessionLabelRequest,
    SessionListResponse,
    SessionResponse,
    TokenPair,
    UpdateMeRequest,
)
from app.schemas.common import error_responses
from app.services.auth_errors import FeatureNotAvailableError, InvalidRefreshTokenError
from app.services.auth_service import AuthResult

auth_router = APIRouter(prefix="/auth", tags=["Auth"])
me_router = APIRouter(prefix="/me", tags=["Me"])

_SIGN_IN_NOTE = (
    " Web clients using the refresh cookie (FINLEDIQ_AUTH_COOKIE_MODE both/cookie) first call GET /auth/csrf "
    "and send the token as X-CSRF-Token; they then receive the HttpOnly cookie and `tokens.refresh_token` is "
    "null. Mobile clients send `X-Client-Type: mobile` and receive a body token."
)


def _signed_in(result: AuthResult, use_cookie: bool, response: Response) -> AuthResponse:
    if use_cookie:
        transport.set_refresh_cookie(
            response, result.tokens.refresh_token, result.tokens.refresh_token_expires_at
        )
        transport.clear_pre_session_cookie(response)
    return present.auth_response(result, cookie=use_cookie)


# ============================================================================= sign-in


@auth_router.get(
    "/csrf",
    response_model=CsrfResponse,
    summary="CSRF token for cookie-based web sign-in, refresh and sign-out",
    description="Public. With a valid refresh cookie: the session's token (stable for the session). "
    "Otherwise a pre-session token bound to a short-lived HttpOnly cookie, for sign-in. Never rotates the "
    "refresh token. 404 FEATURE_NOT_AVAILABLE while the refresh cookie is not in use.",
    responses=error_responses(403, 404, 429),
)
def get_csrf_token(
    request: Request, response: Response, service: AuthServiceDep, client: Client
) -> CsrfResponse:
    if not transport.cookies_in_use():
        raise FeatureNotAvailableError()
    transport.check_csrf_fetch(request)
    service.count_csrf_request(client)
    cookie = request.cookies.get(transport.REFRESH_COOKIE)
    session_id = service.session_for_refresh_token(cookie) if cookie else None
    if session_id is not None:
        return CsrfResponse(csrf_token=session_csrf_token(session_id))
    nonce = new_pre_session_nonce()
    transport.set_pre_session_cookie(response, nonce)
    return CsrfResponse(csrf_token=pre_session_csrf_token(nonce))


@auth_router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=AuthResponse,
    summary="Create an account (phone + password) and sign in",
    description="Public. The new user has no business yet; next step is POST /businesses." + _SIGN_IN_NOTE,
    responses=error_responses(400, 403, 404, 409, 422, 429),
)
def register(
    body: RegisterRequest, request: Request, response: Response, service: AuthServiceDep, client: Client
) -> AuthResponse:
    how = transport.sign_in_transport(request)
    result = service.register(body, dataclasses.replace(client, client_type=how.client_type))
    return _signed_in(result, how.use_cookie, response)


@auth_router.post(
    "/login",
    response_model=AuthResponse,
    summary="Sign in with phone + password",
    description="Public. If `user.must_change_password` is true, the client must call "
    "POST /me/change-password before using other endpoints. 429 ACCOUNT_TEMPORARILY_LOCKED after repeated "
    "failures for the phone number (whether or not it has an account); 429 RATE_LIMITED for too many "
    "requests from one address." + _SIGN_IN_NOTE,
    responses=error_responses(400, 401, 403, 404, 422, 429),
)
def login(
    body: LoginRequest, request: Request, response: Response, service: AuthServiceDep, client: Client
) -> AuthResponse:
    how = transport.sign_in_transport(request)
    result = service.login(
        body.phone, body.password, dataclasses.replace(client, client_type=how.client_type)
    )
    return _signed_in(result, how.use_cookie, response)


# ============================================================================= tokens


@auth_router.post(
    "/refresh",
    response_model=TokenPair,
    summary="Exchange a refresh token for a new token pair",
    description="Public (the refresh token is the credential): the HttpOnly cookie (web; requires "
    "X-CSRF-Token, an allowed Origin and a JSON body `{}`) OR `refresh_token` in the body (mobile / "
    "body-mode web) — never both (400 CONFLICTING_CREDENTIALS). With the cookie, the new refresh token is "
    "returned only in the cookie. Repeating a refresh with the previous token within a few seconds "
    "returns the same new tokens; an older token ends the session.",
    responses=error_responses(400, 401, 403, 404, 422, 429),
)
def refresh(
    request: Request,
    response: Response,
    service: AuthServiceDep,
    client: Client,
    body: RefreshRequest | None = None,
) -> TokenPair:
    credential = transport.refresh_credential(request, body.refresh_token if body else None)
    if credential is None:
        raise InvalidRefreshTokenError()
    try:
        tokens = service.refresh(credential.token, client)
    except InvalidRefreshTokenError as exc:
        if credential.from_cookie:
            exc.headers = {**(exc.headers or {}), "Set-Cookie": transport.cleared_refresh_cookie_header()}
        raise
    if credential.from_cookie:
        transport.set_refresh_cookie(response, tokens.refresh_token, tokens.refresh_token_expires_at)
    return present.token_pair(tokens, cookie=credential.from_cookie)


@auth_router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out (end this session)",
    description="Public (the refresh token is the credential, from the cookie or the body). 204 also for "
    "unknown or already-ended sessions; 403 CSRF_CHECK_FAILED if a cookie request fails the CSRF checks. "
    "Clears the refresh cookie.",
    responses=error_responses(400, 403, 422),
)
def logout(request: Request, service: AuthServiceDep, body: LogoutRequest | None = None) -> Response:
    credential = transport.refresh_credential(request, body.refresh_token if body else None)
    if credential is not None:
        service.logout(credential.token)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    if transport.cookies_in_use():
        transport.clear_refresh_cookie(response)
    return response


# ============================================================================= password recovery


@auth_router.post(
    "/password-recovery/request",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=RecoveryRequestedResponse,
    summary="Send a password recovery code by SMS",
    description="Public. Always 202 with the same body, whether or not the number has an account (an SMS is "
    "sent only to an existing account). 503 RECOVERY_UNAVAILABLE while no SMS provider is configured; "
    "429 RATE_LIMITED (per address, per number: one code per minute, 5 per day).",
    responses=error_responses(422, 429, 503),
)
def request_recovery_code(
    body: RecoveryRequest, service: RecoveryServiceDep, sms: Sms, client: Client, background: BackgroundTasks
) -> RecoveryRequestedResponse:
    result = service.request_code(body.phone, client)
    if result.outgoing is not None:
        background.add_task(deliver, sms, result.outgoing)
    return RecoveryRequestedResponse(resend_after_seconds=result.resend_after_seconds)


@auth_router.post(
    "/password-recovery/verify",
    response_model=ResetTokenResponse,
    summary="Check the SMS code and get a single-use reset token",
    description="Public. 400 INVALID_RECOVERY_CODE for a wrong, expired or used code and for unknown numbers "
    "alike. A code allows 5 attempts.",
    responses=error_responses(400, 422, 429),
)
def verify_recovery_code(
    body: RecoveryVerifyRequest, service: RecoveryServiceDep, client: Client
) -> ResetTokenResponse:
    issued = service.verify_code(body.phone, body.code, client)
    return ResetTokenResponse(reset_token=issued.reset_token, expires_in=issued.expires_in)


@auth_router.post(
    "/password-recovery/reset",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Set a new password with the reset token",
    description="Public (the reset token is the credential, single use, 10 minutes). Ends every session of "
    "the account; the user then signs in with the new password. 400 INVALID_RESET_TOKEN, 422 WEAK_PASSWORD.",
    responses=error_responses(400, 422, 429),
)
def reset_password(body: RecoveryResetRequest, service: RecoveryServiceDep, client: Client) -> Response:
    service.reset_password(body.reset_token, body.new_password, client)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ============================================================================= me


@me_router.get(
    "",
    response_model=MeResponse,
    summary="Current user, their businesses and available features",
    description="Authenticated. Allowed even while a password change is required.",
    responses=error_responses(401),
)
def get_me(principal: PrincipalAllowingPasswordChange, service: AccountServiceDep) -> MeResponse:
    return present.me_response(service.get_account(principal))


@me_router.patch(
    "",
    response_model=MeResponse,
    summary="Update own profile",
    description="Authenticated. Phone number cannot be changed.",
    responses=error_responses(400, 401, 403, 422),
)
def update_me(body: UpdateMeRequest, principal: CurrentPrincipal, service: AccountServiceDep) -> MeResponse:
    return present.me_response(service.update_profile(principal, body))


@me_router.post(
    "/change-password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Change own password",
    description="Authenticated (allowed while a password change is required). Ends all other sessions; "
    "the current session stays valid.",
    responses=error_responses(400, 401, 422),
)
def change_password(
    body: ChangePasswordRequest, principal: PrincipalAllowingPasswordChange, service: AuthServiceDep
) -> Response:
    service.change_password(principal, body.current_password, body.new_password)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ============================================================================= device sessions (§19)


@me_router.get(
    "/sessions",
    response_model=SessionListResponse,
    summary="My active sessions (devices)",
    description="Authenticated. Active, unexpired sessions, newest first; `current` marks this device.",
    responses=error_responses(401, 403),
)
def list_sessions(principal: CurrentPrincipal, service: AuthServiceDep) -> SessionListResponse:
    return present.session_list_response(service.list_sessions(principal))


@me_router.post(
    "/sessions/revoke-others",
    response_model=RevokedSessionsResponse,
    summary="Sign out all other devices",
    description="Authenticated. This device stays signed in.",
    responses=error_responses(401, 403),
)
def revoke_other_sessions(principal: CurrentPrincipal, service: AuthServiceDep) -> RevokedSessionsResponse:
    return RevokedSessionsResponse(revoked=service.revoke_other_sessions(principal))


@me_router.patch(
    "/sessions/current",
    response_model=SessionResponse,
    summary="Name this device",
    description='Authenticated. For example "Shop tablet" (1-60 characters).',
    responses=error_responses(401, 403, 422),
)
def label_current_session(
    body: SessionLabelRequest, principal: CurrentPrincipal, service: AuthServiceDep
) -> SessionResponse:
    return present.session_response(service.label_current_session(principal, body.device_label))


@me_router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out one device",
    description="Authenticated. 204 also if it was already signed out; 404 SESSION_NOT_FOUND if it is not "
    "one of my sessions. Revoking the current session signs this device out and clears the refresh cookie.",
    responses=error_responses(401, 403, 404, 422),
)
def revoke_session(session_id: uuid.UUID, principal: CurrentPrincipal, service: AuthServiceDep) -> Response:
    service.revoke_session(principal, session_id)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    if session_id == principal.session_id and transport.cookies_in_use():
        transport.clear_refresh_cookie(response)
    return response
