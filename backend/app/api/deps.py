"""Shared FastAPI dependencies: database session, services and authentication."""

from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder, get_audit_recorder
from app.core.client_ip import resolve_client_ip
from app.core.database import get_db
from app.core.errors import NotAuthenticatedError
from app.core.security import Principal
from app.core.sms import SmsSender, get_sms_sender
from app.services.account_service import AccountService
from app.services.auth_errors import PasswordChangeRequiredError
from app.services.auth_service import AuthService, ClientInfo
from app.services.business_service import BusinessService
from app.services.member_service import MemberService
from app.services.product_category_service import ProductCategoryService
from app.services.product_service import ProductService
from app.services.recovery_service import RecoveryService

DbSession = Annotated[Session, Depends(get_db)]
Audit = Annotated[AuditRecorder, Depends(get_audit_recorder)]
Sms = Annotated[SmsSender, Depends(get_sms_sender)]

_bearer = HTTPBearer(auto_error=False, description="Access token from /api/v1/auth/login")


def get_auth_service(session: DbSession, audit: Audit) -> AuthService:
    return AuthService(session, audit)


def get_account_service(session: DbSession, audit: Audit) -> AccountService:
    return AccountService(session, audit)


def get_business_service(session: DbSession, audit: Audit) -> BusinessService:
    return BusinessService(session, audit)


def get_member_service(session: DbSession, audit: Audit) -> MemberService:
    return MemberService(session, audit)


def get_product_service(session: DbSession, audit: Audit) -> ProductService:
    return ProductService(session, audit)


def get_product_category_service(session: DbSession, audit: Audit) -> ProductCategoryService:
    return ProductCategoryService(session, audit)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
AccountServiceDep = Annotated[AccountService, Depends(get_account_service)]
BusinessServiceDep = Annotated[BusinessService, Depends(get_business_service)]
MemberServiceDep = Annotated[MemberService, Depends(get_member_service)]
ProductServiceDep = Annotated[ProductService, Depends(get_product_service)]
ProductCategoryServiceDep = Annotated[ProductCategoryService, Depends(get_product_category_service)]


def get_recovery_service(session: DbSession, audit: Audit, sms: Sms) -> RecoveryService:
    return RecoveryService(session, audit, sms)


RecoveryServiceDep = Annotated[RecoveryService, Depends(get_recovery_service)]


def client_info(request: Request) -> ClientInfo:
    """User agent and client IP (X-Forwarded-For only from FINLEDIQ_TRUSTED_PROXIES). The client type is
    decided per endpoint by ``app.api.auth_transport``; WEB here."""
    peer = request.client.host if request.client else None
    return ClientInfo(
        user_agent=request.headers.get("user-agent"),
        ip_address=resolve_client_ip(peer, request.headers.get("x-forwarded-for")),
    )


Client = Annotated[ClientInfo, Depends(client_info)]


def get_principal_allowing_password_change(
    service: AuthServiceDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Principal:
    """Authenticated caller, even if they still must change a temporary password.

    Only for: GET /me and POST /me/change-password.
    """
    return _authenticate(service, credentials, allow_password_change=True)


def get_current_principal(
    service: AuthServiceDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Principal:
    """Authenticated caller who has no pending forced password change (default for all endpoints)."""
    return _authenticate(service, credentials, allow_password_change=False)


def _authenticate(
    service: AuthService, credentials: HTTPAuthorizationCredentials | None, *, allow_password_change: bool
) -> Principal:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise NotAuthenticatedError()
    user, principal = service.authenticate(credentials.credentials)
    if user.must_change_password and not allow_password_change:
        raise PasswordChangeRequiredError()
    return principal


CurrentPrincipal = Annotated[Principal, Depends(get_current_principal)]
PrincipalAllowingPasswordChange = Annotated[Principal, Depends(get_principal_allowing_password_change)]
