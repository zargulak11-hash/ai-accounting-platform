"""FINLEDIQ Mini roles and permissions.

Mini has two fixed roles per business (approved by the product owner):

* OWNER  — creates the business; full control of business data, settings and staff.
* SELLER — staff account created by the owner; reads the business (Module 01) and the product catalog
           (Module 02), but never purchase prices. Checkout permissions are added by Module 04.

Permission codes follow ``resource:action`` so future modules can extend this table, and a later
configurable-roles feature (FINLEDIQ Business) can reuse the same codes.
"""

from enum import StrEnum

from app.core.config import get_settings


class Permission(StrEnum):
    BUSINESS_READ = "business:read"
    BUSINESS_UPDATE = "business:update"
    BUSINESS_SETTINGS_UPDATE = "business_settings:update"
    BUSINESS_DEACTIVATE = "business:deactivate"
    BUSINESS_RESTORE = "business:restore"
    MEMBER_READ = "member:read"
    MEMBER_MANAGE = "member:manage"
    # Module 02 — Products & Barcodes
    PRODUCT_READ = "product:read"
    PRODUCT_MANAGE = "product:manage"
    PRODUCT_COST_READ = "product_cost:read"


class MemberRole(StrEnum):
    OWNER = "owner"
    SELLER = "seller"


ROLE_PERMISSIONS: dict[MemberRole, frozenset[Permission]] = {
    MemberRole.OWNER: frozenset(Permission),
    MemberRole.SELLER: frozenset({Permission.BUSINESS_READ, Permission.PRODUCT_READ}),
}


def role_has_permission(role: MemberRole, permission: Permission) -> bool:
    return permission in ROLE_PERMISSIONS[role]


def permissions_for(role: MemberRole) -> list[str]:
    return sorted(p.value for p in ROLE_PERMISSIONS[role])


def accessible_roles() -> tuple[MemberRole, ...]:
    """Roles whose memberships grant access. Sellers only while staff accounts are enabled (§13, D-04)."""
    if get_settings().staff_accounts_enabled:
        return tuple(MemberRole)
    return (MemberRole.OWNER,)
