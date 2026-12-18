"""Real two-connection test: product creation and a base-currency change cannot race (D-06).

Unlike other DB tests, this one must COMMIT on separate connections (row locks are only visible across
connections). It creates its own rows and deletes them afterwards. ``lock_timeout`` turns "would block"
into an immediate, assertable error instead of a hanging test.
"""

import uuid
from collections.abc import Iterator

import pytest
from psycopg.errors import LockNotAvailable
from sqlalchemy import Engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.permissions import Permission
from app.core.security import Principal
from app.schemas.business import BusinessCreate, BusinessSettingsUpdate
from app.schemas.product import ProductCreate
from app.services.business_access import BusinessAccessService
from app.services.business_errors import BaseCurrencyLockedError
from app.services.business_service import BusinessService
from app.services.product_service import ProductService
from tests.conftest import InMemoryAuditRecorder
from tests.factories import make_user, principal_for

pytestmark = pytest.mark.db

_PRODUCT = ProductCreate.model_validate({"name": "Bread", "selling_price": "3"})


@pytest.fixture
def committed(engine: Engine) -> Iterator[tuple[Principal, uuid.UUID]]:
    """A committed owner + business (deleted again after the test)."""
    audit = InMemoryAuditRecorder()
    with Session(engine, expire_on_commit=False) as session:
        user = make_user(session)
        session.commit()
        owner = principal_for(user)
        access = BusinessService(session, audit).create_business(owner, BusinessCreate(name="Race Shop"))
        business_id = access.business.id
    try:
        yield owner, business_id
    finally:
        with engine.begin() as conn:
            params = {"b": business_id, "u": owner.user_id}
            conn.execute(text("DELETE FROM product_barcodes WHERE business_id = :b"), params)
            conn.execute(text("DELETE FROM products WHERE business_id = :b"), params)
            conn.execute(text("DELETE FROM business_members WHERE business_id = :b"), params)
            conn.execute(text("DELETE FROM businesses WHERE id = :b"), params)
            conn.execute(text("DELETE FROM users WHERE id = :u"), params)


def _short_lock_timeout(session: Session) -> None:
    session.execute(text("SET LOCAL lock_timeout = '300ms'"))


def test_currency_change_waits_for_an_in_flight_product_creation(
    engine: Engine, committed: tuple[Principal, uuid.UUID]
) -> None:
    owner, business_id = committed
    audit = InMemoryAuditRecorder()
    with Session(engine) as creating, Session(engine) as changing:
        # Connection 1: product creation is in progress (authorized + shared settings lock, not committed).
        access = BusinessAccessService(creating).authorize(owner, business_id, Permission.PRODUCT_MANAGE)
        BusinessAccessService(creating).lock_settings_for_share(access)

        # Connection 2: the currency change cannot get its FOR UPDATE lock while creation is in flight.
        _short_lock_timeout(changing)
        with pytest.raises(OperationalError) as blocked:
            BusinessService(changing, audit).update_settings(
                owner, business_id, BusinessSettingsUpdate(base_currency="USD")
            )
        assert isinstance(blocked.value.orig, LockNotAvailable)  # waited for the FOR UPDATE lock
        changing.rollback()

        # Creation finishes; afterwards the guard sees the product and blocks the change.
        ProductService(creating, audit).create_product(owner, business_id, _PRODUCT)
        with pytest.raises(BaseCurrencyLockedError):
            BusinessService(changing, audit).update_settings(
                owner, business_id, BusinessSettingsUpdate(base_currency="USD")
            )


def test_product_creation_waits_for_an_in_flight_currency_change(
    engine: Engine, committed: tuple[Principal, uuid.UUID]
) -> None:
    owner, business_id = committed
    audit = InMemoryAuditRecorder()
    with Session(engine) as changing, Session(engine) as creating:
        # Connection 1: a currency change holds FOR UPDATE on the settings row (not committed yet).
        BusinessAccessService(changing).authorize(owner, business_id, Permission.BUSINESS_SETTINGS_UPDATE)
        changing.execute(
            text("SELECT 1 FROM business_settings WHERE business_id = :b FOR UPDATE"), {"b": business_id}
        )

        # Connection 2: product creation cannot take its shared lock until the change is finished.
        _short_lock_timeout(creating)
        with pytest.raises(OperationalError) as blocked:
            ProductService(creating, audit).create_product(owner, business_id, _PRODUCT)
        assert isinstance(blocked.value.orig, LockNotAvailable)  # waited for the FOR SHARE lock
        creating.rollback()

        changing.rollback()  # the currency change ends; creation now proceeds normally
        created = ProductService(creating, audit).create_product(owner, business_id, _PRODUCT)
        assert created.product.business_id == business_id
