"""MemberService rules against the PostgreSQL test database."""

import uuid

import pytest
from sqlalchemy.orm import Session

from app.core.errors import PermissionDeniedError
from app.core.passwords import verify_password
from app.core.permissions import MemberRole
from app.core.security import Principal
from app.models.business import BusinessMember, MemberStatus
from app.repositories.user_repository import UserRepository
from app.schemas.business import BusinessCreate
from app.schemas.member import SellerCreate
from app.services.auth_errors import PhoneAlreadyRegisteredError, WeakPasswordError
from app.services.business_errors import (
    BusinessDeactivatedError,
    BusinessNotFoundError,
    MemberHasOtherBusinessesError,
    MemberNotFoundError,
    OwnerMemberImmutableError,
)
from app.services.business_service import BusinessService
from app.services.member_service import MemberService
from tests.conftest import InMemoryAuditRecorder
from tests.factories import make_user, principal_for, random_phone

pytestmark = pytest.mark.db

TEMP = "Temp-pass-9"


@pytest.fixture
def members(db_session: Session, audit: InMemoryAuditRecorder) -> MemberService:
    return MemberService(db_session, audit)


@pytest.fixture
def owner_and_business(db_session: Session, audit: InMemoryAuditRecorder) -> tuple[Principal, uuid.UUID]:
    owner = principal_for(make_user(db_session))
    access = BusinessService(db_session, audit).create_business(owner, BusinessCreate(name="Dilshod Market"))
    return owner, access.business.id


def _seller(phone: str | None = None) -> SellerCreate:
    return SellerCreate(phone=phone or random_phone(), full_name="Seller One", temporary_password=TEMP)


def test_owner_creates_seller_with_temporary_password(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID], audit: InMemoryAuditRecorder
) -> None:
    owner, business_id = owner_and_business
    member = members.create_seller(owner, business_id, _seller())
    assert member.role == "seller"
    assert member.status == "active"
    assert member.user.must_change_password is True
    assert verify_password(member.user.password_hash, TEMP)
    assert [m.role for m in members.list_members(owner, business_id)] == ["owner", "seller"]
    assert audit.actions()[-1] == "business_member.created"


def test_existing_phone_is_rejected(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID], db_session: Session
) -> None:
    owner, business_id = owner_and_business
    existing = make_user(db_session)
    with pytest.raises(PhoneAlreadyRegisteredError):
        members.create_seller(owner, business_id, _seller(existing.phone))


def test_concurrent_duplicate_seller_phone_is_409_not_500(
    members: MemberService,
    owner_and_business: tuple[Principal, uuid.UUID],
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owner, business_id = owner_and_business
    existing = make_user(db_session)
    monkeypatch.setattr(UserRepository, "get_by_phone", lambda *_a, **_k: None)  # race past the pre-check
    with pytest.raises(PhoneAlreadyRegisteredError):
        members.create_seller(owner, business_id, _seller(existing.phone))


def test_weak_temporary_password(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID]
) -> None:
    owner, business_id = owner_and_business
    data = SellerCreate(phone=random_phone(), full_name="Seller One", temporary_password="123")
    with pytest.raises(WeakPasswordError) as exc:
        members.create_seller(owner, business_id, data)
    assert exc.value.details[0]["field"] == "temporary_password"


def test_seller_cannot_manage_staff(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID], db_session: Session
) -> None:
    owner, business_id = owner_and_business
    seller_member = members.create_seller(owner, business_id, _seller())
    seller = Principal(user_id=seller_member.user_id, session_id=uuid.uuid4())
    with pytest.raises(PermissionDeniedError):
        members.list_members(seller, business_id)
    with pytest.raises(PermissionDeniedError):
        members.create_seller(seller, business_id, _seller())


def test_other_owner_cannot_touch_my_staff(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID], db_session: Session
) -> None:
    owner, business_id = owner_and_business
    member = members.create_seller(owner, business_id, _seller())
    stranger = principal_for(make_user(db_session))
    with pytest.raises(BusinessNotFoundError):
        members.update_status(stranger, business_id, member.id, MemberStatus.DEACTIVATED)


def test_deactivate_and_reactivate_seller(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID]
) -> None:
    owner, business_id = owner_and_business
    member = members.create_seller(owner, business_id, _seller())
    assert (
        members.update_status(owner, business_id, member.id, MemberStatus.DEACTIVATED).status == "deactivated"
    )
    assert members.update_status(owner, business_id, member.id, MemberStatus.ACTIVE).status == "active"


def test_owner_membership_is_immutable(
    members: MemberService, owner_and_business: tuple[Principal, uuid.UUID], db_session: Session
) -> None:
    owner, business_id = owner_and_business
    owner_member = next(m for m in members.list_members(owner, business_id) if m.role == "owner")
    with pytest.raises(OwnerMemberImmutableError):
        members.update_status(owner, business_id, owner_member.id, MemberStatus.DEACTIVATED)
    with pytest.raises(OwnerMemberImmutableError):
        members.reset_password(owner, business_id, owner_member.id, TEMP)


def test_unknown_member(members: MemberService, owner_and_business: tuple[Principal, uuid.UUID]) -> None:
    owner, business_id = owner_and_business
    with pytest.raises(MemberNotFoundError):
        members.update_status(owner, business_id, uuid.uuid4(), MemberStatus.DEACTIVATED)


def test_reset_password(members: MemberService, owner_and_business: tuple[Principal, uuid.UUID]) -> None:
    owner, business_id = owner_and_business
    member = members.create_seller(owner, business_id, _seller())
    member.user.must_change_password = False
    members.reset_password(owner, business_id, member.id, "Another-temp-1")
    assert member.user.must_change_password is True
    assert verify_password(member.user.password_hash, "Another-temp-1")


def test_reset_password_refused_when_seller_works_elsewhere(
    members: MemberService,
    owner_and_business: tuple[Principal, uuid.UUID],
    db_session: Session,
    audit: InMemoryAuditRecorder,
) -> None:
    owner, business_id = owner_and_business
    member = members.create_seller(owner, business_id, _seller())
    other_business = BusinessService(db_session, audit).create_business(
        principal_for(make_user(db_session)), BusinessCreate(name="Other Shop")
    )
    db_session.add(
        BusinessMember(
            business_id=other_business.business.id, user_id=member.user_id, role=MemberRole.SELLER.value
        )
    )
    db_session.flush()
    with pytest.raises(MemberHasOtherBusinessesError):
        members.reset_password(owner, business_id, member.id, "Another-temp-1")


def test_staff_changes_blocked_in_deactivated_business(
    members: MemberService,
    owner_and_business: tuple[Principal, uuid.UUID],
    db_session: Session,
    audit: InMemoryAuditRecorder,
) -> None:
    owner, business_id = owner_and_business
    BusinessService(db_session, audit).deactivate_business(owner, business_id, "Dilshod Market")
    with pytest.raises(BusinessDeactivatedError):
        members.create_seller(owner, business_id, _seller())
