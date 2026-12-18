"""Map service results to API response schemas (keeps routes and services free of presentation code)."""

from collections.abc import Iterable

from app.core.client_ip import mask_ip
from app.core.config import AuthCookieMode, get_settings
from app.core.csrf import session_csrf_token
from app.core.sms import get_sms_sender
from app.core.units import UNITS, Unit
from app.models.business import Business, BusinessMember, BusinessSettings
from app.models.product import Product, ProductStatus
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    FeatureFlags,
    MeResponse,
    MyBusinessMembership,
    SessionListResponse,
    SessionResponse,
    TokenPair,
    UserResponse,
)
from app.schemas.business import (
    BusinessListResponse,
    BusinessResponse,
    BusinessSettingsResponse,
    BusinessSummary,
)
from app.schemas.member import MemberListResponse, MemberResponse
from app.schemas.product import (
    CategoryListResponse,
    CategoryRef,
    CategoryResponse,
    ProductBarcodeResponse,
    ProductListResponse,
    ProductResponse,
    UnitLabelsResponse,
    UnitListResponse,
    UnitResponse,
)
from app.services.account_service import AccountView
from app.services.auth_service import AuthResult, IssuedTokens, SessionView
from app.services.business_access import BusinessAccess
from app.services.business_service import BusinessPage
from app.services.product_category_service import CategoryView
from app.services.product_service import ProductContext, ProductPage, ProductResult


def _columns(obj: object, fields: Iterable[str]) -> dict[str, object]:
    return {name: getattr(obj, name) for name in fields if hasattr(obj, name)}


# ----------------------------------------------------------------------------- auth / account


def token_pair(tokens: IssuedTokens, *, cookie: bool = False) -> TokenPair:
    """``cookie=True``: the refresh token travels only in the HttpOnly cookie; the body has the CSRF token."""
    return TokenPair(
        access_token=tokens.access_token,
        access_token_expires_in=tokens.access_token_expires_in,
        refresh_token=None if cookie else tokens.refresh_token,
        refresh_token_expires_at=tokens.refresh_token_expires_at,
        csrf_token=session_csrf_token(tokens.session_id) if cookie else None,
    )


def user_response(user: User) -> UserResponse:
    return UserResponse.model_validate(user)


def auth_response(result: AuthResult, *, cookie: bool = False) -> AuthResponse:
    return AuthResponse(user=user_response(result.user), tokens=token_pair(result.tokens, cookie=cookie))


def feature_flags() -> FeatureFlags:
    settings = get_settings()
    return FeatureFlags(
        staff_accounts=settings.staff_accounts_enabled,
        password_recovery_sms=get_sms_sender().available,
        refresh_cookie=settings.auth_cookie_mode is not AuthCookieMode.BODY,
    )


def session_response(view: SessionView) -> SessionResponse:
    s = view.session
    return SessionResponse(
        id=s.id,
        client_type=s.client_type,
        device_label=s.device_label,
        user_agent=s.user_agent,
        ip_address_masked=mask_ip(s.last_ip_address or s.ip_address),
        created_at=s.created_at,
        last_used_at=s.last_used_at,
        expires_at=s.expires_at,
        idle_expires_at=view.idle_expires_at,
        current=view.current,
    )


def session_list_response(views: list[SessionView]) -> SessionListResponse:
    return SessionListResponse(items=[session_response(v) for v in views])


def me_response(view: AccountView) -> MeResponse:
    return MeResponse(
        **user_response(view.user).model_dump(),
        features=feature_flags(),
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


# ----------------------------------------------------------------------------- products (Module 02)


def _product(product: Product, context: ProductContext) -> ProductResponse:
    """The ONLY place a product becomes a response: purchase prices are removed for non-cost viewers."""
    return ProductResponse(
        id=product.id,
        name=product.name,
        description=product.description,
        sku=product.sku,
        unit=Unit(product.unit),
        category=None if product.category is None else CategoryRef.model_validate(product.category),
        purchase_price=product.purchase_price if context.can_see_cost else None,
        selling_price=product.selling_price,
        currency=context.currency,
        barcodes=[ProductBarcodeResponse.model_validate(b) for b in product.barcodes],
        status=ProductStatus(product.status),
        deactivated_at=product.deactivated_at,
        version=product.version,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def product_response(result: ProductResult) -> ProductResponse:
    return _product(result.product, result.context)


def product_list_response(page: ProductPage) -> ProductListResponse:
    return ProductListResponse(
        items=[_product(p, page.context) for p in page.items],
        page=page.page,
        page_size=page.page_size,
        total=page.total,
    )


def category_response(view: CategoryView) -> CategoryResponse:
    category = view.category
    return CategoryResponse.model_validate(
        {**_columns(category, CategoryResponse.model_fields), "product_count": view.product_count}
    )


def category_list_response(views: list[CategoryView]) -> CategoryListResponse:
    return CategoryListResponse(items=[category_response(v) for v in views], total=len(views))


def unit_list_response() -> UnitListResponse:
    return UnitListResponse(
        items=[
            UnitResponse(
                code=info.code,
                fractional=info.fractional,
                quantity_decimals=info.quantity_decimals,
                labels=UnitLabelsResponse(tg=info.labels.tg, ru=info.labels.ru, en=info.labels.en),
            )
            for info in UNITS.values()
        ]
    )
