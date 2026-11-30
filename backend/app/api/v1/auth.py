"""Authentication endpoints (/api/v1/auth) and the signed-in user (/api/v1/me)."""

from fastapi import APIRouter, Response, status

from app.api.deps import (
    AccountServiceDep,
    AuthServiceDep,
    Client,
    CurrentPrincipal,
    PrincipalAllowingPasswordChange,
)
from app.api.v1 import presenters as present
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    LogoutRequest,
    MeResponse,
    RefreshRequest,
    RegisterRequest,
    TokenPair,
    UpdateMeRequest,
)
from app.schemas.common import error_responses

auth_router = APIRouter(prefix="/auth", tags=["Auth"])
me_router = APIRouter(prefix="/me", tags=["Me"])


@auth_router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=AuthResponse,
    summary="Create an account (phone + password) and sign in",
    description="Public. The new user has no business yet; next step is POST /businesses.",
    responses=error_responses(400, 409, 422),
)
def register(body: RegisterRequest, service: AuthServiceDep, client: Client) -> AuthResponse:
    return present.auth_response(service.register(body, client))


@auth_router.post(
    "/login",
    response_model=AuthResponse,
    summary="Sign in with phone + password",
    description="Public. If `user.must_change_password` is true, the client must call "
    "POST /me/change-password before using other endpoints.",
    responses=error_responses(400, 401, 422, 429),
)
def login(body: LoginRequest, service: AuthServiceDep, client: Client) -> AuthResponse:
    return present.auth_response(service.login(body.phone, body.password, client))


@auth_router.post(
    "/refresh",
    response_model=TokenPair,
    summary="Exchange a refresh token for a new token pair",
    description="Public (the refresh token is the credential). The old refresh token stops working.",
    responses=error_responses(400, 401, 422),
)
def refresh(body: RefreshRequest, service: AuthServiceDep, client: Client) -> TokenPair:
    return present.token_pair(service.refresh(body.refresh_token, client))


@auth_router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out (end this session)",
    description="Public (the refresh token is the credential). Always 204, also for unknown tokens.",
    responses=error_responses(400, 422),
)
def logout(body: LogoutRequest, service: AuthServiceDep) -> Response:
    service.logout(body.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@me_router.get(
    "",
    response_model=MeResponse,
    summary="Current user and their businesses",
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
