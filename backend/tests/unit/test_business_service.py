"""BusinessService rules against the PostgreSQL test database."""

import uuid

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import PermissionDeniedError
from app.core.permissions import MemberRole
from app.core.security import Principal
from app.models.business import Business, BusinessMember
from app.repositories.business_repository import BusinessRepository
from app.schemas.business import (
    BusinessCreate,
    BusinessSettingsUpdate,
    BusinessSort,
    BusinessStatusFilter,
    BusinessUpdate,
)
from app.services.business_errors import (
    BusinessAlreadyDeactivatedError,
    BusinessDeactivatedError,
    BusinessNotDeactivatedError,
    BusinessNotFoundError,
    ConfirmationMismatchError,
    DuplicateBusinessError,
    VersionConflictError,
)
from app.services.business_service import BusinessService
from tests.conftest import InMemoryAuditRecorder
from tests.factories import make_user, principal_for

pytestmark = pytest.mark.db


@pytest.fixture
def service(db_session: Session, audit: InMemoryAuditRecorder) -> BusinessService:
    return BusinessService(db_session, audit)


def _data(**overrides: object) -> BusinessCreate:
    values: dict[str, object] = {"name": "Dilshod Market"}
    values.update(overrides)
    return BusinessCreate.model_validate(values)


def _add_member(
    session: Session, business_id: uuid.UUID, role: MemberRole, status: str = "active"
) -> Principal:
    user = make_user(session)
    session.add(BusinessMember(business_id=business_id, user_id=user.id, role=role.value, status=status))
    session.flush()
    return principal_for(user)


class TestCreate:
    def test_creates_business_settings_and_owner(
        self, service: BusinessService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data())
        assert access.role is MemberRole.OWNER
        business = db_session.get(Business, access.business.id)
        assert business is not None
        assert (business.country_code, business.status, business.created_by) == (
            "TJ",
            "active",
            owner.user_id,
        )
        settings = business.settings
        assert (settings.base_currency, settings.timezone, settings.language, settings.date_format) == (
            "TJS",
            "Asia/Dushanbe",
            "tg",
            "DD.MM.YYYY",
        )
        members = db_session.scalars(
            select(BusinessMember).where(BusinessMember.business_id == business.id)
        ).all()
        assert [(m.user_id, m.role) for m in members] == [(owner.user_id, "owner")]
        assert audit.actions() == ["business.created"]

    def test_country_scoped_tax_id_uniqueness(self, service: BusinessService, db_session: Session) -> None:
        service.create_business(
            principal_for(make_user(db_session)), _data(tax_identification_number="510012345")
        )
        with pytest.raises(DuplicateBusinessError) as exc:
            service.create_business(
                principal_for(make_user(db_session)), _data(tax_identification_number="510-012 345")
            )
        assert exc.value.details[0]["field"] == "tax_identification_number"
        other_country = service.create_business(
            principal_for(make_user(db_session)),
            _data(tax_identification_number="510012345", country_code="UZ"),
        )
        assert other_country.business.country_code == "UZ"

    def test_database_constraint_catches_race(
        self, service: BusinessService, db_session: Session, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        service.create_business(principal_for(make_user(db_session)), _data(registration_number="R-1"))
        monkeypatch.setattr(BusinessRepository, "find_identifier_conflict", lambda *_a, **_k: None)
        with pytest.raises(DuplicateBusinessError):
            service.create_business(principal_for(make_user(db_session)), _data(registration_number="r1"))

    def test_creation_is_atomic(
        self, service: BusinessService, db_session: Session, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def broken(self: BusinessRepository, member: BusinessMember) -> None:
            member.role = "superuser"  # violates CHECK constraint → whole transaction must roll back
            db_session.add(member)

        monkeypatch.setattr(BusinessRepository, "add_member", broken)
        with pytest.raises(Exception, match="role_valid"):
            service.create_business(principal_for(make_user(db_session)), _data(name="Atomic Shop"))
        assert db_session.scalar(select(Business).where(Business.name == "Atomic Shop")) is None


class TestAccessAndList:
    def test_non_member_and_deactivated_member_get_not_found(
        self, service: BusinessService, db_session: Session
    ) -> None:
        access = service.create_business(principal_for(make_user(db_session)), _data())
        with pytest.raises(BusinessNotFoundError):
            service.get_business(principal_for(make_user(db_session)), access.business.id)
        former = _add_member(db_session, access.business.id, MemberRole.SELLER, status="deactivated")
        with pytest.raises(BusinessNotFoundError):
            service.get_business(former, access.business.id)

    def test_seller_can_read_but_not_change(self, service: BusinessService, db_session: Session) -> None:
        access = service.create_business(principal_for(make_user(db_session)), _data())
        seller = _add_member(db_session, access.business.id, MemberRole.SELLER)
        assert service.get_business(seller, access.business.id).role is MemberRole.SELLER
        assert service.get_settings(seller, access.business.id).base_currency == "TJS"
        with pytest.raises(PermissionDeniedError):
            service.update_business(seller, access.business.id, BusinessUpdate(city="Khujand"))
        with pytest.raises(PermissionDeniedError):
            service.update_settings(seller, access.business.id, BusinessSettingsUpdate(language="ru"))
        with pytest.raises(PermissionDeniedError):
            service.deactivate_business(seller, access.business.id, "Dilshod Market")

    def test_list_only_own_businesses_with_search_and_paging(
        self, service: BusinessService, db_session: Session
    ) -> None:
        me = principal_for(make_user(db_session))
        for name in ("Alpha Foods", "Beta Textiles", "Gamma Foods"):
            service.create_business(me, _data(name=name))
        service.create_business(principal_for(make_user(db_session)), _data(name="Other Foods"))
        page = service.list_businesses(
            me,
            search="foods",
            status=BusinessStatusFilter.ACTIVE,
            sort=BusinessSort.NAME_ASC,
            page=1,
            page_size=1,
        )
        assert page.total == 2
        assert [b.name for b, _ in page.items] == ["Alpha Foods"]
        literal = service.list_businesses(
            me, search="%", status=BusinessStatusFilter.ALL, sort=BusinessSort.NAME_ASC, page=1, page_size=10
        )
        assert literal.total == 0


class TestUpdate:
    def test_partial_update_and_audit_diff(
        self, service: BusinessService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data())
        service.update_business(owner, access.business.id, BusinessUpdate(city="Khujand"))
        assert (access.business.city, access.business.version) == ("Khujand", 2)
        assert audit.events[-1].changes == {"city": {"old": None, "new": "Khujand"}}

    def test_no_op_update(
        self, service: BusinessService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data(city="Dushanbe"))
        service.update_business(owner, access.business.id, BusinessUpdate(city="Dushanbe"))
        assert access.business.version == 1
        assert audit.actions() == ["business.created"]

    def test_identifier_change_rechecks_uniqueness(
        self, service: BusinessService, db_session: Session
    ) -> None:
        service.create_business(principal_for(make_user(db_session)), _data(tax_identification_number="111"))
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data(tax_identification_number="222"))
        with pytest.raises(DuplicateBusinessError):
            service.update_business(
                owner, access.business.id, BusinessUpdate(tax_identification_number="111")
            )

    def test_optimistic_locking(self, service: BusinessService, db_session: Session) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data())
        service.update_business(owner, access.business.id, BusinessUpdate(city="One"))
        with pytest.raises(VersionConflictError):
            service.update_business(owner, access.business.id, BusinessUpdate(city="Two", version=1))
        db_session.execute(
            text("UPDATE businesses SET version = version + 1 WHERE id = :id"), {"id": access.business.id}
        )
        with pytest.raises(VersionConflictError):
            service.update_business(owner, access.business.id, BusinessUpdate(city="Lost update"))

    def test_settings_update(
        self, service: BusinessService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data())
        settings = service.update_settings(
            owner, access.business.id, BusinessSettingsUpdate(base_currency="usd", language="ru")
        )
        assert (settings.base_currency, settings.language, settings.version) == ("USD", "ru", 2)
        assert audit.events[-1].action == "business_settings.updated"


class TestDeactivation:
    def test_lifecycle(
        self, service: BusinessService, db_session: Session, audit: InMemoryAuditRecorder
    ) -> None:
        owner = principal_for(make_user(db_session))
        access = service.create_business(owner, _data())
        with pytest.raises(ConfirmationMismatchError):
            service.deactivate_business(owner, access.business.id, "Dilshod")
        service.deactivate_business(owner, access.business.id, "  dilshod   MARKET ")
        assert access.business.status == "deactivated"
        assert access.business.deactivated_by == owner.user_id
        assert service.get_business(owner, access.business.id).business.status == "deactivated"
        with pytest.raises(BusinessDeactivatedError):
            service.update_business(owner, access.business.id, BusinessUpdate(city="X City"))
        with pytest.raises(BusinessAlreadyDeactivatedError):
            service.deactivate_business(owner, access.business.id, "Dilshod Market")
        service.restore_business(owner, access.business.id)
        assert access.business.status == "active"
        with pytest.raises(BusinessNotDeactivatedError):
            service.restore_business(owner, access.business.id)
        assert audit.actions()[-2:] == ["business.deactivated", "business.restored"]
