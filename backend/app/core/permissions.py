"""FINLEDIQ Mini roles and permissions.

Mini has two fixed roles per business (approved by the product owner):

* OWNER  — creates the business; full control of business data, settings and staff.
* SELLER — staff account created by the owner; read access to the business in Module 01.
           Checkout permissions are added by the Sales module (Module 04).

Permission codes follow ``resource:action`` so future modules can extend this table, and a later
configurable-roles feature (FINLEDIQ Business) can reuse the same codes.
"""

from enum import StrEnum


class Permission(StrEnum):
    BUSINESS_READ = "business:read"
    BUSINESS_UPDATE = "business:update"
    BUSINESS_SETTINGS_UPDATE = "business_settings:update"
    BUSINESS_DEACTIVATE = "business:deactivate"
    BUSINESS_RESTORE = "business:restore"
    MEMBER_READ = "member:read"
    MEMBER_MANAGE = "member:manage"


class MemberRole(StrEnum):
    OWNER = "owner"
    SELLER = "seller"


ROLE_PERMISSIONS: dict[MemberRole, frozenset[Permission]] = {
    MemberRole.OWNER: frozenset(Permission),
    MemberRole.SELLER: frozenset({Permission.BUSINESS_READ}),
}


def role_has_permission(role: MemberRole, permission: Permission) -> bool:
    return permission in ROLE_PERMISSIONS[role]


def permissions_for(role: MemberRole) -> list[str]:
    return sorted(p.value for p in ROLE_PERMISSIONS[role])
