"""Products and barcodes (Module 02): create, read, list, search, lookup, update, deactivate, restore.

Every method starts with ``BusinessAccessService.authorize``; repositories receive only the authorized
business id. Writes require ``product:manage`` (owner) and an active business. Purchase prices are hidden
from callers without ``product_cost:read`` by ``ProductContext.can_see_cost`` (applied by the presenter).
"""

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, NoReturn

from sqlalchemy.orm import Session

from app.core.audit import AuditRecorder
from app.core.errors import AppError
from app.core.guards import ChangeGuardRegistry, GuardContext, GuardedChange
from app.core.permissions import Permission, role_has_permission
from app.core.security import Principal
from app.models.product import (
    MAX_BARCODES_PER_PRODUCT,
    CategoryStatus,
    Product,
    ProductBarcode,
    ProductStatus,
)
from app.repositories.product_repository import ProductListQuery, ProductRepository
from app.schemas.product import (
    BarcodeCreate,
    CategoryFilter,
    ProductCreate,
    ProductSort,
    ProductUpdate,
    StatusFilter,
    normalize_sku,
)
from app.services.business_access import BusinessAccess, BusinessAccessService
from app.services.common import apply_changes, check_version, commit, record
from app.services.guard_registry import default_guard_registry
from app.services.product_errors import (
    BarcodeNotFoundError,
    CategoryAssignmentNotFoundError,
    CategoryDeactivatedError,
    DuplicateBarcodeError,
    DuplicateSkuError,
    ProductAlreadyDeactivatedError,
    ProductBarcodeNotFoundError,
    ProductNotDeactivatedError,
    ProductNotFoundError,
    ProductUnitLockedError,
    TooManyBarcodesError,
)

_ENTITY = "product"
_BARCODE_ENTITY = "product_barcode"
_SKU_UNIQUE = "uq_products_business_sku"
_BARCODE_UNIQUE = "uq_product_barcodes_business_id_barcode"
_CATEGORY_FK = "fk_products_category_id_product_categories"


@dataclass(frozen=True, slots=True)
class ProductContext:
    """What the caller may see: currency of the business and whether purchase prices are visible."""

    currency: str
    can_see_cost: bool

    @classmethod
    def of(cls, access: BusinessAccess) -> "ProductContext":
        return cls(
            currency=access.business.settings.base_currency,
            can_see_cost=role_has_permission(access.role, Permission.PRODUCT_COST_READ),
        )


@dataclass(frozen=True, slots=True)
class ProductResult:
    product: Product
    context: ProductContext


@dataclass(frozen=True, slots=True)
class ProductPage:
    items: list[Product]
    context: ProductContext
    page: int
    page_size: int
    total: int


def _constraint_errors(field: str, barcode: str | None = None) -> dict[str, Callable[[], AppError]]:
    """Unique/FK violations that can only happen through a race after our pre-checks."""
    return {
        _SKU_UNIQUE: DuplicateSkuError,
        _BARCODE_UNIQUE: lambda: DuplicateBarcodeError(barcode or "", None, field=field),
        _CATEGORY_FK: CategoryAssignmentNotFoundError,
    }


class ProductService:
    def __init__(
        self, session: Session, audit: AuditRecorder, guards: ChangeGuardRegistry | None = None
    ) -> None:
        self._session = session
        self._repo = ProductRepository(session)
        self._access = BusinessAccessService(session)
        self._audit = audit
        self._guards = guards if guards is not None else default_guard_registry()

    # ================================================================= queries

    def list_products(
        self,
        principal: Principal,
        business_id: uuid.UUID,
        *,
        search: str | None,
        status: StatusFilter,
        category: CategoryFilter | None,
        has_barcode: bool | None,
        sort: ProductSort,
        page: int,
        page_size: int,
    ) -> ProductPage:
        access = self._access.authorize(principal, business_id, Permission.PRODUCT_READ)
        query = ProductListQuery(
            business_id=access.business.id,
            search=(search or "").strip() or None,
            status=status,
            category=category,
            has_barcode=has_barcode,
            sort=sort,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        items, total = self._repo.list_products(query)
        return ProductPage(
            items=items, context=ProductContext.of(access), page=page, page_size=page_size, total=total
        )

    def get_product(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID
    ) -> ProductResult:
        access = self._access.authorize(principal, business_id, Permission.PRODUCT_READ)
        return ProductResult(self._product(access, product_id), ProductContext.of(access))

    def lookup_by_barcode(self, principal: Principal, business_id: uuid.UUID, barcode: str) -> ProductResult:
        """Exact match within the business; returns active AND deactivated products."""
        access = self._access.authorize(principal, business_id, Permission.PRODUCT_READ)
        product = self._repo.find_by_barcode(access.business.id, barcode)
        if product is None:
            raise BarcodeNotFoundError()
        return ProductResult(product, ProductContext.of(access))

    # ================================================================= commands

    def create_product(
        self, principal: Principal, business_id: uuid.UUID, data: ProductCreate
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        # Shared lock on the settings row: a concurrent base-currency change waits for this transaction
        # (or this one waits for it), so its "no products yet" guard can never be bypassed.
        self._access.lock_settings_for_share(access)
        biz = access.business.id

        if data.category_id is not None:
            self._ensure_category_assignable(biz, data.category_id)
        sku_normalized = None if data.sku is None else normalize_sku(data.sku)
        if sku_normalized is not None and self._repo.sku_taken(biz, sku_normalized):
            self._fail(DuplicateSkuError())
        self._ensure_barcodes_free(biz, data.barcodes, field="barcodes")

        product = Product(
            id=uuid.uuid4(),
            business_id=biz,
            name=data.name,
            description=data.description,
            sku=data.sku,
            sku_normalized=sku_normalized,
            unit=data.unit.value,
            category_id=data.category_id,
            purchase_price=data.purchase_price,
            selling_price=data.selling_price,
            status=ProductStatus.ACTIVE.value,
            created_by=principal.user_id,
            updated_by=principal.user_id,
        )
        product.barcodes = [
            ProductBarcode(id=uuid.uuid4(), business_id=biz, barcode=code, created_by=principal.user_id)
            for code in data.barcodes
        ]
        self._repo.add(product)
        first_barcode = data.barcodes[0] if len(data.barcodes) == 1 else None
        commit(self._session, _constraint_errors("barcodes", first_barcode))

        fields = data.model_dump(exclude_none=True)
        self._record(
            "product.created",
            product.id,
            biz,
            principal,
            {k: {"old": None, "new": v} for k, v in fields.items()},
        )
        return self._result(access, product.id)

    def update_product(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID, data: ProductUpdate
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        biz = access.business.id
        product = self._product(access, product_id)
        check_version(product.version, data.version)
        changes = data.changes()

        new_category = changes.get("category_id")
        if new_category is not None and new_category != product.category_id:
            self._ensure_category_assignable(biz, new_category)
        if "sku" in changes:
            sku_normalized = None if changes["sku"] is None else normalize_sku(changes["sku"])
            if sku_normalized is not None and self._repo.sku_taken(
                biz, sku_normalized, exclude_product_id=product.id
            ):
                self._fail(DuplicateSkuError())
        if "unit" in changes and changes["unit"] != product.unit:
            self._ensure_unit_change_allowed(biz, product.id)

        diff = apply_changes(product, changes)
        if not diff:
            return ProductResult(product, ProductContext.of(access))
        if "sku" in diff:
            product.sku_normalized = None if product.sku is None else normalize_sku(product.sku)
        product.updated_by = principal.user_id
        commit(self._session, _constraint_errors("sku"))
        self._record("product.updated", product.id, biz, principal, diff)
        return self._result(access, product.id)

    def deactivate_product(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        product = self._product(access, product_id)
        if product.status == ProductStatus.DEACTIVATED.value:
            raise ProductAlreadyDeactivatedError()
        return self._set_status(access, product, principal, ProductStatus.DEACTIVATED, "product.deactivated")

    def restore_product(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        product = self._product(access, product_id)
        if product.status != ProductStatus.DEACTIVATED.value:
            raise ProductNotDeactivatedError()
        return self._set_status(access, product, principal, ProductStatus.ACTIVE, "product.restored")

    def add_barcode(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID, data: BarcodeCreate
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        biz = access.business.id
        # Row lock: two concurrent additions cannot both pass the 10-barcode limit.
        product = self._product(access, product_id, for_update=True)
        if len(product.barcodes) >= MAX_BARCODES_PER_PRODUCT:
            self._fail(TooManyBarcodesError())
        self._ensure_barcodes_free(biz, [data.barcode], field="barcode")

        barcode = ProductBarcode(
            id=uuid.uuid4(), business_id=biz, barcode=data.barcode, created_by=principal.user_id
        )
        product.barcodes.append(barcode)
        commit(self._session, _constraint_errors("barcode", data.barcode))
        self._record_barcode(
            "product_barcode.added", barcode.id, product, principal, {"old": None, "new": data.barcode}
        )
        return self._result(access, product.id)

    def remove_barcode(
        self, principal: Principal, business_id: uuid.UUID, product_id: uuid.UUID, barcode_id: uuid.UUID
    ) -> ProductResult:
        access = self._manage(principal, business_id)
        product = self._product(access, product_id)
        barcode = self._repo.get_barcode(access.business.id, product.id, barcode_id)
        if barcode is None:
            raise ProductBarcodeNotFoundError()
        removed_id, removed_code = barcode.id, barcode.barcode
        product.barcodes.remove(barcode)  # delete-orphan cascade removes the row
        commit(self._session)
        self._record_barcode(
            "product_barcode.removed", removed_id, product, principal, {"old": removed_code, "new": None}
        )
        return self._result(access, product.id)

    # ================================================================= internals

    def _manage(self, principal: Principal, business_id: uuid.UUID) -> BusinessAccess:
        return self._access.authorize(principal, business_id, Permission.PRODUCT_MANAGE, require_active=True)

    def _product(self, access: BusinessAccess, product_id: uuid.UUID, *, for_update: bool = False) -> Product:
        product = self._repo.get_product(access.business.id, product_id, for_update=for_update)
        if product is None:
            raise ProductNotFoundError()
        return product

    def _result(self, access: BusinessAccess, product_id: uuid.UUID) -> ProductResult:
        """Reload after a write so server defaults, the category and barcode order are current."""
        product = self._repo.get_product(access.business.id, product_id, refresh=True)
        if product is None:  # pragma: no cover - the row was written in this request
            raise ProductNotFoundError()
        return ProductResult(product, ProductContext.of(access))

    def _set_status(
        self,
        access: BusinessAccess,
        product: Product,
        principal: Principal,
        status: ProductStatus,
        action: str,
    ) -> ProductResult:
        old = product.status
        product.status = status.value
        product.deactivated_at = datetime.now(UTC) if status is ProductStatus.DEACTIVATED else None
        product.updated_by = principal.user_id
        commit(self._session)
        self._record(
            action, product.id, product.business_id, principal, {"status": {"old": old, "new": status.value}}
        )
        return self._result(access, product.id)

    def _ensure_category_assignable(self, business_id: uuid.UUID, category_id: uuid.UUID) -> None:
        category = self._repo.get_category(business_id, category_id)
        if category is None:
            self._fail(CategoryAssignmentNotFoundError())
        elif category.status != CategoryStatus.ACTIVE.value:
            self._fail(CategoryDeactivatedError())

    def _ensure_barcodes_free(self, business_id: uuid.UUID, barcodes: list[str], *, field: str) -> None:
        conflict = self._repo.find_barcode_conflict(business_id, barcodes)
        if conflict is not None:
            self._fail(DuplicateBarcodeError(conflict.barcode, conflict.product_name, field=field))

    def _ensure_unit_change_allowed(self, business_id: uuid.UUID, product_id: uuid.UUID) -> None:
        context = GuardContext(business_id=business_id, entity_id=product_id)
        if self._guards.blocking_reasons(GuardedChange.PRODUCT_UNIT_CHANGE, self._session, context):
            self._fail(ProductUnitLockedError())

    def _fail(self, error: Exception) -> NoReturn:
        """Release locks and pending state before reporting a business-rule violation."""
        self._session.rollback()
        raise error

    def _record(
        self,
        action: str,
        product_id: uuid.UUID,
        business_id: uuid.UUID,
        principal: Principal,
        changes: dict[str, dict[str, Any]],
    ) -> None:
        record(
            self._audit,
            action,
            entity_type=_ENTITY,
            entity_id=product_id,
            actor_user_id=principal.user_id,
            business_id=business_id,
            changes=changes,
        )

    def _record_barcode(
        self,
        action: str,
        barcode_id: uuid.UUID,
        product: Product,
        principal: Principal,
        change: dict[str, Any],
    ) -> None:
        record(
            self._audit,
            action,
            entity_type=_BARCODE_ENTITY,
            entity_id=barcode_id,
            actor_user_id=principal.user_id,
            business_id=product.business_id,
            changes={"barcode": change, "product_id": {"old": product.id, "new": product.id}},
        )
