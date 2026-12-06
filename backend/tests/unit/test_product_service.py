"""ProductService / ProductCategoryService / ProductCatalog rules against the PostgreSQL test database."""

import uuid
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import PermissionDeniedError
from app.core.guards import ChangeGuardRegistry, GuardContext, GuardedChange
from app.core.permissions import MemberRole
from app.core.security import Principal
from app.models.business import BusinessMember
from app.models.product import Product, ProductBarcode
from app.repositories.product_repository import ProductRepository
from app.schemas.business import BusinessCreate
from app.schemas.product import (
    BarcodeCreate,
    CategoryCreate,
    CategoryFilter,
    CategoryUpdate,
    ProductCreate,
    ProductSort,
    ProductUpdate,
    StatusFilter,
)
from app.services.business_errors import BusinessDeactivatedError, BusinessNotFoundError, VersionConflictError
from app.services.business_service import BusinessService
from app.services.product_catalog import ProductCatalog, is_sellable, unit_info
from app.services.product_category_service import ProductCategoryService
from app.services.product_errors import (
    BarcodeNotFoundError,
    CategoryAlreadyDeactivatedError,
    CategoryAssignmentNotFoundError,
    CategoryDeactivatedError,
    CategoryNotDeactivatedError,
    DuplicateBarcodeError,
    DuplicateCategoryError,
    DuplicateSkuError,
    ProductAlreadyDeactivatedError,
    ProductBarcodeNotFoundError,
    ProductNotDeactivatedError,
    ProductNotFoundError,
    ProductUnitLockedError,
    TooManyBarcodesError,
)
from app.services.product_guards import ProductsExistGuard
from app.services.product_service import ProductService
from tests.conftest import InMemoryAuditRecorder
from tests.factories import make_user, principal_for

pytestmark = pytest.mark.db


@pytest.fixture
def products(db_session: Session, audit: InMemoryAuditRecorder) -> ProductService:
    return ProductService(db_session, audit)


@pytest.fixture
def categories(db_session: Session, audit: InMemoryAuditRecorder) -> ProductCategoryService:
    return ProductCategoryService(db_session, audit)


def _shop(
    db_session: Session, audit: InMemoryAuditRecorder, name: str = "Dilshod Market"
) -> tuple[Principal, uuid.UUID]:
    owner = principal_for(make_user(db_session))
    access = BusinessService(db_session, audit).create_business(owner, BusinessCreate(name=name))
    return owner, access.business.id


def _seller(db_session: Session, business_id: uuid.UUID) -> Principal:
    user = make_user(db_session)
    db_session.add(BusinessMember(business_id=business_id, user_id=user.id, role=MemberRole.SELLER.value))
    db_session.flush()
    return principal_for(user)


def _new(**overrides: Any) -> ProductCreate:
    values: dict[str, Any] = {"name": "Coca-Cola 0.5 L", "selling_price": "7.00"}
    values.update(overrides)
    return ProductCreate.model_validate(values)


def _list(service: ProductService, principal: Principal, business_id: uuid.UUID, **kw: Any) -> list[str]:
    params: dict[str, Any] = {
        "search": None,
        "status": StatusFilter.ACTIVE,
        "category": None,
        "has_barcode": None,
        "sort": ProductSort.NAME_ASC,
        "page": 1,
        "page_size": 100,
    }
    params.update(kw)
    return [p.name for p in service.list_products(principal, business_id, **params).items]


class TestCreateAndRead:
    def test_create_with_barcodes_and_audit(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        result = products.create_product(
            owner, biz, _new(sku="cola-05", purchase_price="5.2", barcodes=["5449000000996", "111"])
        )
        product = result.product
        assert (product.sku, product.sku_normalized, product.unit, product.status) == (
            "cola-05",
            "COLA-05",
            "pcs",
            "active",
        )
        assert product.selling_price == Decimal("7.00")
        assert product.purchase_price == Decimal("5.2")
        assert sorted(b.barcode for b in product.barcodes) == ["111", "5449000000996"]
        assert all(b.business_id == biz for b in product.barcodes)
        assert (product.created_by, product.updated_by) == (owner.user_id, owner.user_id)
        assert result.context.currency == "TJS"
        assert result.context.can_see_cost is True
        assert audit.actions()[-1] == "product.created"

    def test_seller_reads_without_cost_and_cannot_write(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        created = products.create_product(owner, biz, _new(purchase_price="5"))
        seller = _seller(db_session, biz)
        seen = products.get_product(seller, biz, created.product.id)
        assert seen.context.can_see_cost is False
        page = products.list_products(
            seller,
            biz,
            search=None,
            status=StatusFilter.ALL,
            category=None,
            has_barcode=None,
            sort=ProductSort.NAME_ASC,
            page=1,
            page_size=10,
        )
        assert page.context.can_see_cost is False
        with pytest.raises(PermissionDeniedError):
            products.create_product(seller, biz, _new(name="Other"))
        with pytest.raises(PermissionDeniedError):
            products.update_product(
                seller, biz, created.product.id, ProductUpdate.model_validate({"selling_price": "1"})
            )
        with pytest.raises(PermissionDeniedError):
            products.add_barcode(seller, biz, created.product.id, BarcodeCreate(barcode="999"))

    def test_other_business_and_unknown_ids_are_not_found(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner_a, biz_a = _shop(db_session, audit, "Shop A")
        owner_b, biz_b = _shop(db_session, audit, "Shop B")
        product_a = products.create_product(owner_a, biz_a, _new(barcodes=["777"])).product
        with pytest.raises(BusinessNotFoundError):
            products.get_product(owner_b, biz_a, product_a.id)
        with pytest.raises(ProductNotFoundError):  # A's product through B's business
            products.get_product(owner_b, biz_b, product_a.id)
        with pytest.raises(ProductNotFoundError):
            products.get_product(owner_a, biz_a, uuid.uuid4())
        with pytest.raises(BarcodeNotFoundError):
            products.lookup_by_barcode(owner_b, biz_b, "777")

    def test_writes_on_deactivated_business(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        BusinessService(db_session, audit).deactivate_business(owner, biz, "Dilshod Market")
        with pytest.raises(BusinessDeactivatedError):
            products.create_product(owner, biz, _new())
        assert _list(products, owner, biz) == []  # reads still work


class TestUniqueness:
    def test_barcode_unique_per_business_including_deactivated(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        first = products.create_product(owner, biz, _new(barcodes=["5449000000996"])).product
        products.deactivate_product(owner, biz, first.id)
        with pytest.raises(DuplicateBarcodeError) as exc:
            products.create_product(owner, biz, _new(name="Other", barcodes=["5449000000996"]))
        assert "Coca-Cola 0.5 L" in exc.value.message
        assert exc.value.details[0]["field"] == "barcodes"
        other_owner, other_biz = _shop(db_session, audit, "Other Shop")
        products.create_product(other_owner, other_biz, _new(barcodes=["5449000000996"]))  # other tenant: ok

    def test_sku_unique_case_insensitive_and_freed_by_clearing(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        first = products.create_product(owner, biz, _new(sku="COLA-05")).product
        products.deactivate_product(owner, biz, first.id)
        with pytest.raises(DuplicateSkuError):
            products.create_product(owner, biz, _new(name="Other", sku="cola-05"))
        products.update_product(owner, biz, first.id, ProductUpdate.model_validate({"sku": None}))
        second = products.create_product(owner, biz, _new(name="Other", sku="cola-05")).product
        assert second.sku_normalized == "COLA-05"
        with pytest.raises(DuplicateSkuError):
            products.update_product(owner, biz, first.id, ProductUpdate(sku="Cola-05"))

    def test_database_constraints_catch_races(
        self,
        products: ProductService,
        db_session: Session,
        audit: InMemoryAuditRecorder,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        owner, biz = _shop(db_session, audit)
        products.create_product(owner, biz, _new(sku="S-1", barcodes=["123"]))
        monkeypatch.setattr(ProductRepository, "sku_taken", lambda *_a, **_k: False)
        monkeypatch.setattr(ProductRepository, "find_barcode_conflict", lambda *_a, **_k: None)
        with pytest.raises(DuplicateSkuError):
            products.create_product(owner, biz, _new(name="Second", sku="s-1"))
        with pytest.raises(DuplicateBarcodeError):
            products.create_product(owner, biz, _new(name="Third", barcodes=["123"]))


class TestUpdate:
    def test_partial_update_version_and_no_op(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        product = products.create_product(owner, biz, _new()).product
        updated = products.update_product(
            owner, biz, product.id, ProductUpdate.model_validate({"selling_price": "7.5"})
        )
        assert (updated.product.selling_price, updated.product.version) == (Decimal("7.5"), 2)
        assert audit.events[-1].changes == {
            "selling_price": {"old": Decimal("7.0000"), "new": Decimal("7.5")}
        }
        same = products.update_product(
            owner, biz, product.id, ProductUpdate.model_validate({"selling_price": "7.50"})
        )
        assert same.product.version == 2  # numerically equal → no change
        with pytest.raises(VersionConflictError):
            products.update_product(owner, biz, product.id, ProductUpdate(name="New name", version=1))
        db_session.execute(
            text("UPDATE products SET version = version + 1 WHERE id = :id"), {"id": product.id}
        )
        with pytest.raises(VersionConflictError):
            products.update_product(owner, biz, product.id, ProductUpdate(name="Lost update"))

    def test_category_assignment_rules(
        self,
        products: ProductService,
        categories: ProductCategoryService,
        db_session: Session,
        audit: InMemoryAuditRecorder,
    ) -> None:
        owner, biz = _shop(db_session, audit)
        other_owner, other_biz = _shop(db_session, audit, "Other Shop")
        foreign = categories.create_category(other_owner, other_biz, CategoryCreate(name="Foreign"))
        drinks = categories.create_category(owner, biz, CategoryCreate(name="Drinks"))
        with pytest.raises(CategoryAssignmentNotFoundError):
            products.create_product(owner, biz, _new(category_id=str(foreign.category.id)))
        with pytest.raises(CategoryAssignmentNotFoundError):
            products.create_product(owner, biz, _new(category_id=str(uuid.uuid4())))
        product = products.create_product(owner, biz, _new(category_id=str(drinks.category.id))).product
        assert product.category is not None
        assert product.category.name == "Drinks"
        categories.deactivate_category(owner, biz, drinks.category.id)
        with pytest.raises(CategoryDeactivatedError):
            products.create_product(owner, biz, _new(name="Fanta", category_id=str(drinks.category.id)))
        # Existing products keep a deactivated category; clearing it works.
        cleared = products.update_product(
            owner, biz, product.id, ProductUpdate.model_validate({"category_id": None})
        )
        assert cleared.product.category is None

    def test_unit_change_guard(self, db_session: Session, audit: InMemoryAuditRecorder) -> None:
        class _StockExists:
            reason = "stock_movements_exist"

            def __init__(self) -> None:
                self.contexts: list[GuardContext] = []

            def blocks(self, session: Session, context: GuardContext) -> bool:
                self.contexts.append(context)
                return True

        guard = _StockExists()
        registry = ChangeGuardRegistry()
        registry.register(GuardedChange.PRODUCT_UNIT_CHANGE, guard)
        service = ProductService(db_session, audit, guards=registry)
        owner, biz = _shop(db_session, audit)
        product = service.create_product(owner, biz, _new()).product
        service.update_product(owner, biz, product.id, ProductUpdate(name="Renamed"))  # no unit change: ok
        with pytest.raises(ProductUnitLockedError) as exc:
            service.update_product(owner, biz, product.id, ProductUpdate.model_validate({"unit": "kg"}))
        assert exc.value.details[0]["field"] == "unit"
        assert guard.contexts == [GuardContext(business_id=biz, entity_id=product.id)]
        # Without guards (Module 02 default) the unit can change.
        default = ProductService(db_session, audit)
        assert (
            default.update_product(
                owner, biz, product.id, ProductUpdate.model_validate({"unit": "kg"})
            ).product.unit
            == "kg"
        )


class TestLifecycleAndBarcodes:
    def test_deactivate_restore(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        product = products.create_product(owner, biz, _new(barcodes=["42"])).product
        with pytest.raises(ProductNotDeactivatedError):
            products.restore_product(owner, biz, product.id)
        deactivated = products.deactivate_product(owner, biz, product.id).product
        assert (deactivated.status, deactivated.deactivated_at is not None) == ("deactivated", True)
        with pytest.raises(ProductAlreadyDeactivatedError):
            products.deactivate_product(owner, biz, product.id)
        assert products.lookup_by_barcode(owner, biz, "42").product.status == "deactivated"
        assert _list(products, owner, biz) == []
        restored = products.restore_product(owner, biz, product.id).product
        assert (restored.status, restored.deactivated_at) == ("active", None)
        assert audit.actions()[-2:] == ["product.deactivated", "product.restored"]

    def test_add_remove_barcodes_and_limit(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        product = products.create_product(owner, biz, _new(barcodes=[str(i) for i in range(9)])).product
        tenth = products.add_barcode(owner, biz, product.id, BarcodeCreate(barcode="X-10")).product
        assert len(tenth.barcodes) == 10
        with pytest.raises(TooManyBarcodesError):
            products.add_barcode(owner, biz, product.id, BarcodeCreate(barcode="X-11"))
        zero = next(b.id for b in tenth.barcodes if b.barcode == "0")
        products.remove_barcode(owner, biz, product.id, zero)
        with pytest.raises(DuplicateBarcodeError):  # already on this very product
            products.add_barcode(owner, biz, product.id, BarcodeCreate(barcode="X-10"))
        x10 = next(b.id for b in tenth.barcodes if b.barcode == "X-10")
        removed = products.remove_barcode(owner, biz, product.id, x10)
        assert "X-10" not in [b.barcode for b in removed.product.barcodes]
        assert db_session.scalar(select(ProductBarcode).where(ProductBarcode.barcode == "X-10")) is None
        other = products.create_product(owner, biz, _new(name="Other")).product
        moved = products.add_barcode(owner, biz, other.id, BarcodeCreate(barcode="X-10")).product  # reuse
        assert [b.barcode for b in moved.barcodes] == ["X-10"]
        assert audit.actions()[-1] == "product_barcode.added"

    def test_barcode_of_another_product_cannot_be_removed(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        first = products.create_product(owner, biz, _new(barcodes=["1"])).product
        second = products.create_product(owner, biz, _new(name="Other")).product
        with pytest.raises(ProductBarcodeNotFoundError):
            products.remove_barcode(owner, biz, second.id, first.barcodes[0].id)


class TestListAndSearch:
    def test_search_filters_sort_and_paging(
        self,
        products: ProductService,
        categories: ProductCategoryService,
        db_session: Session,
        audit: InMemoryAuditRecorder,
    ) -> None:
        owner, biz = _shop(db_session, audit)
        drinks = categories.create_category(owner, biz, CategoryCreate(name="Drinks")).category
        products.create_product(
            owner, biz, _new(name="Cola", sku="DR-1", category_id=str(drinks.id), barcodes=["100"])
        )
        products.create_product(owner, biz, _new(name="Bread", selling_price="3"))
        products.create_product(owner, biz, _new(name="Apple juice", sku="dr-2", selling_price="12"))
        other_owner, other_biz = _shop(db_session, audit, "Other")
        products.create_product(other_owner, other_biz, _new(name="Cola from other shop", barcodes=["100"]))

        assert _list(products, owner, biz) == ["Apple juice", "Bread", "Cola"]
        assert _list(products, owner, biz, search="cOl") == ["Cola"]  # name contains, case-insensitive
        assert _list(products, owner, biz, search="dr-") == ["Apple juice", "Cola"]  # SKU prefix
        assert _list(products, owner, biz, search="100") == ["Cola"]  # exact barcode, own business only
        assert _list(products, owner, biz, search="10") == []  # barcode is exact, not prefix
        assert _list(products, owner, biz, search="%") == []  # LIKE wildcards are literal
        assert _list(products, owner, biz, has_barcode=False) == ["Apple juice", "Bread"]
        assert _list(products, owner, biz, sort=ProductSort.PRICE_DESC) == ["Apple juice", "Cola", "Bread"]
        assert _list(products, owner, biz, category=CategoryFilter(category_id=drinks.id)) == ["Cola"]
        assert _list(products, owner, biz, category=CategoryFilter(without_category=True)) == [
            "Apple juice",
            "Bread",
        ]
        page = products.list_products(
            owner,
            biz,
            search=None,
            status=StatusFilter.ALL,
            category=None,
            has_barcode=None,
            sort=ProductSort.NAME_ASC,
            page=2,
            page_size=2,
        )
        assert (page.total, [p.name for p in page.items]) == (3, ["Cola"])


class TestCategories:
    def test_lifecycle_uniqueness_and_counts(
        self,
        products: ProductService,
        categories: ProductCategoryService,
        db_session: Session,
        audit: InMemoryAuditRecorder,
    ) -> None:
        owner, biz = _shop(db_session, audit)
        drinks = categories.create_category(owner, biz, CategoryCreate(name="Drinks"))
        assert drinks.product_count == 0
        with pytest.raises(DuplicateCategoryError):
            categories.create_category(owner, biz, CategoryCreate(name="  drinks "))
        snacks = categories.create_category(owner, biz, CategoryCreate(name="Snacks")).category
        with pytest.raises(DuplicateCategoryError):
            categories.rename_category(owner, biz, snacks.id, CategoryUpdate(name="DRINKS"))
        renamed = categories.rename_category(
            owner, biz, drinks.category.id, CategoryUpdate(name="drinks", version=1)
        )
        assert (renamed.category.name, renamed.category.version) == ("drinks", 2)

        products.create_product(owner, biz, _new(category_id=str(drinks.category.id)))
        hidden = products.create_product(
            owner, biz, _new(name="Old", category_id=str(drinks.category.id))
        ).product
        products.deactivate_product(owner, biz, hidden.id)
        listed = {
            v.category.name: v.product_count for v in categories.list_categories(owner, biz, StatusFilter.ALL)
        }
        assert listed == {"drinks": 1, "Snacks": 0}  # only active products are counted

        categories.deactivate_category(owner, biz, snacks.id)
        with pytest.raises(CategoryAlreadyDeactivatedError):
            categories.deactivate_category(owner, biz, snacks.id)
        assert [v.category.name for v in categories.list_categories(owner, biz, StatusFilter.ACTIVE)] == [
            "drinks"
        ]
        categories.restore_category(owner, biz, snacks.id)
        with pytest.raises(CategoryNotDeactivatedError):
            categories.restore_category(owner, biz, snacks.id)
        assert audit.actions()[-2:] == ["product_category.deactivated", "product_category.restored"]

    def test_seller_reads_categories_only(
        self, categories: ProductCategoryService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        categories.create_category(owner, biz, CategoryCreate(name="Drinks"))
        seller = _seller(db_session, biz)
        assert len(categories.list_categories(seller, biz, StatusFilter.ACTIVE)) == 1
        with pytest.raises(PermissionDeniedError):
            categories.create_category(seller, biz, CategoryCreate(name="Snacks"))


class TestGuardAndCatalog:
    def test_products_exist_guard(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner, biz = _shop(db_session, audit)
        guard = ProductsExistGuard()
        ctx = GuardContext(business_id=biz)
        assert guard.blocks(db_session, ctx) is False
        product = products.create_product(owner, biz, _new()).product
        assert guard.blocks(db_session, ctx) is True
        products.deactivate_product(owner, biz, product.id)
        assert guard.blocks(db_session, ctx) is True  # deactivated products still lock the currency
        _, other_biz = _shop(db_session, audit, "Other")
        assert guard.blocks(db_session, GuardContext(business_id=other_biz)) is False

    def test_catalog_is_scoped_to_the_given_business(
        self, products: ProductService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner_a, biz_a = _shop(db_session, audit, "Shop A")
        owner_b, biz_b = _shop(db_session, audit, "Shop B")
        a = products.create_product(owner_a, biz_a, _new(unit="kg", barcodes=["9"])).product
        b = products.create_product(owner_b, biz_b, _new(barcodes=["9"])).product
        catalog = ProductCatalog(db_session)
        assert catalog.get_for_business(biz_a, a.id) is a
        assert catalog.get_for_business(biz_b, a.id) is None
        assert set(catalog.get_many_for_business(biz_a, [a.id, b.id])) == {a.id}
        found = catalog.find_by_barcode(biz_b, "9")
        assert found is not None
        assert found.id == b.id
        assert is_sellable(a) is True
        assert (unit_info(a).fractional, unit_info(a).quantity_decimals) == (True, 3)
        assert db_session.scalar(select(Product.id).where(Product.id == a.id)) == a.id
