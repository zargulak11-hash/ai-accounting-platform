"""Product categories (Module 02): list (owner, seller); create, rename, deactivate, restore (owner).

Categories are flat and managed by each business. Names are unique per business, case-insensitively.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, NoReturn

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.permissions import Permission
from app.core.security import Principal
from app.models.product import CategoryStatus, ProductCategory
from app.repositories.product_repository import ProductRepository
from app.schemas.product import CategoryCreate, CategoryUpdate, StatusFilter, normalize_category_name
from app.services.business_access import BusinessAccess, BusinessAccessService
from app.services.common import check_version, commit, record
from app.services.product_errors import (
    CategoryAlreadyDeactivatedError,
    CategoryNotDeactivatedError,
    CategoryNotFoundError,
    DuplicateCategoryError,
)

_ENTITY = "product_category"
_UNIQUE_ERRORS = {"uq_product_categories_business_id_name_normalized": DuplicateCategoryError}


@dataclass(frozen=True, slots=True)
class CategoryView:
    category: ProductCategory
    product_count: int


class ProductCategoryService:
    def __init__(self, session: Session, audit: AuditRecorder) -> None:
        self._session = session
        self._repo = ProductRepository(session)
        self._access = BusinessAccessService(session)
        self._audit = audit

    def list_categories(
        self, principal: Principal, business_id: uuid.UUID, status: StatusFilter
    ) -> list[CategoryView]:
        access = self._access.authorize(principal, business_id, Permission.PRODUCT_READ)
        rows = self._repo.list_categories(access.business.id, status)
        return [CategoryView(category, count) for category, count in rows]

    def create_category(
        self, principal: Principal, business_id: uuid.UUID, data: CategoryCreate
    ) -> CategoryView:
        access = self._manage(principal, business_id)
        normalized = normalize_category_name(data.name)
        if self._repo.category_name_taken(access.business.id, normalized):
            self._fail(DuplicateCategoryError())
        category = ProductCategory(
            id=uuid.uuid4(),
            business_id=access.business.id,
            name=data.name,
            name_normalized=normalized,
            status=CategoryStatus.ACTIVE.value,
        )
        self._repo.add(category)
        commit(self._session, _UNIQUE_ERRORS)
        self._record(
            "product_category.created", category, principal, {"name": {"old": None, "new": data.name}}
        )
        return CategoryView(category, 0)

    def rename_category(
        self, principal: Principal, business_id: uuid.UUID, category_id: uuid.UUID, data: CategoryUpdate
    ) -> CategoryView:
        access = self._manage(principal, business_id)
        category = self._category(access, category_id)
        check_version(category.version, data.version)
        if data.name != category.name:
            normalized = normalize_category_name(data.name)
            if self._repo.category_name_taken(
                access.business.id, normalized, exclude_category_id=category.id
            ):
                self._fail(DuplicateCategoryError())
            change = {"name": {"old": category.name, "new": data.name}}
            category.name, category.name_normalized = data.name, normalized
            commit(self._session, _UNIQUE_ERRORS)
            self._record("product_category.updated", category, principal, change)
        return self._view(access, category)

    def deactivate_category(
        self, principal: Principal, business_id: uuid.UUID, category_id: uuid.UUID
    ) -> CategoryView:
        access = self._manage(principal, business_id)
        category = self._category(access, category_id)
        if category.status == CategoryStatus.DEACTIVATED.value:
            raise CategoryAlreadyDeactivatedError()
        return self._set_status(access, category, principal, CategoryStatus.DEACTIVATED)

    def restore_category(
        self, principal: Principal, business_id: uuid.UUID, category_id: uuid.UUID
    ) -> CategoryView:
        access = self._manage(principal, business_id)
        category = self._category(access, category_id)
        if category.status != CategoryStatus.DEACTIVATED.value:
            raise CategoryNotDeactivatedError()
        return self._set_status(access, category, principal, CategoryStatus.ACTIVE)

    # ================================================================= internals

    def _manage(self, principal: Principal, business_id: uuid.UUID) -> BusinessAccess:
        return self._access.authorize(principal, business_id, Permission.PRODUCT_MANAGE, require_active=True)

    def _category(self, access: BusinessAccess, category_id: uuid.UUID) -> ProductCategory:
        category = self._repo.get_category(access.business.id, category_id)
        if category is None:
            raise CategoryNotFoundError()
        return category

    def _view(self, access: BusinessAccess, category: ProductCategory) -> CategoryView:
        return CategoryView(category, self._repo.count_active_products(access.business.id, category.id))

    def _set_status(
        self, access: BusinessAccess, category: ProductCategory, principal: Principal, status: CategoryStatus
    ) -> CategoryView:
        change = {"status": {"old": category.status, "new": status.value}}
        category.status = status.value
        category.deactivated_at = datetime.now(UTC) if status is CategoryStatus.DEACTIVATED else None
        commit(self._session)
        action = (
            "product_category.deactivated"
            if status is CategoryStatus.DEACTIVATED
            else "product_category.restored"
        )
        self._record(action, category, principal, change)
        return self._view(access, category)

    def _fail(self, error: Exception) -> NoReturn:
        self._session.rollback()
        raise error

    def _record(
        self, action: str, category: ProductCategory, principal: Principal, changes: dict[str, dict[str, Any]]
    ) -> None:
        record(
            self._audit,
            action,
            entity_type=_ENTITY,
            entity_id=category.id,
            actor_user_id=principal.user_id,
            business_id=category.business_id,
            changes=changes,
        )
