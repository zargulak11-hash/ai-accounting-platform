"""Map service results to API response schemas (keeps routes and services free of presentation code)."""

from collections.abc import Iterable

from app.models.business import Business, BusinessMember, BusinessSettings
from app.models.user import User
from app.schemas.auth import AuthResponse, MeResponse, MyBusinessMembership, TokenPair, UserResponse
from app.schemas.business import (
    BusinessListResponse,
    BusinessResponse,
    BusinessSettingsResponse,
    BusinessSummary,
)
from app.schemas.member import MemberListResponse, MemberResponse
from app.services.account_service import AccountView
from app.services.auth_service import AuthResult, IssuedTokens
from app.services.business_access import BusinessAccess
from app.services.business_service import BusinessPage


def _columns(obj: object, fields: Iterable[str]) -> dict[str, object]:
    return {name: getattr(obj, name) for name in fields if hasattr(obj, name)}


# ----------------------------------------------------------------------------- auth / account


def token_pair(tokens: IssuedTokens) -> TokenPair:
    return TokenPair(
        access_token=tokens.access_token,
        access_token_expires_in=tokens.access_token_expires_in,
        refresh_token=tokens.refresh_token,
        refresh_token_expires_at=tokens.refresh_token_expires_at,
    )


def user_response(user: User) -> UserResponse:
    return UserResponse.model_validate(user)


def auth_response(result: AuthResult) -> AuthResponse:
    return AuthResponse(user=user_response(result.user), tokens=token_pair(result.tokens))


def me_response(view: AccountView) -> MeResponse:
    return MeResponse(
        **user_response(view.user).model_dump(),
        businesses=[
            MyBusinessMembership(
                business_id=business.id,
                business_name=business.name,
                business_status=business.status,
                role=member.role,
                status=member.status,
            )
            for member, business in view.memberships
        ],
    )


# ----------------------------------------------------------------------------- businesses


def business_response(access: BusinessAccess) -> BusinessResponse:
    business = access.business
    return BusinessResponse.model_validate(
        {
            **_columns(business, BusinessResponse.model_fields),
            "base_currency": business.settings.base_currency,
            "timezone": business.settings.timezone,
            "my_role": access.role.value,
            "my_permissions": access.permissions,
        }
    )


def business_list_response(page: BusinessPage) -> BusinessListResponse:
    return BusinessListResponse(
        items=[_summary(business, role.value) for business, role in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


def _summary(business: Business, role: str) -> BusinessSummary:
    return BusinessSummary.model_validate(
        {
            **_columns(business, BusinessSummary.model_fields),
            "base_currency": business.settings.base_currency,
            "my_role": role,
        }
    )


def settings_response(settings: BusinessSettings) -> BusinessSettingsResponse:
    return BusinessSettingsResponse.model_validate(settings)


# ----------------------------------------------------------------------------- members


def member_response(member: BusinessMember) -> MemberResponse:
    return MemberResponse(
        id=member.id,
        user_id=member.user_id,
        phone=member.user.phone,
        full_name=member.user.full_name,
        role=member.role,
        status=member.status,
        must_change_password=member.user.must_change_password,
        created_at=member.created_at,
        updated_at=member.updated_at,
    )


def member_list_response(members: list[BusinessMember]) -> MemberListResponse:
    return MemberListResponse(items=[member_response(m) for m in members], total=len(members))
