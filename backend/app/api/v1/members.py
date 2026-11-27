"""Staff endpoints (/api/v1/businesses/{business_id}/members). Owner only."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentPrincipal, MemberServiceDep
from app.api.v1 import presenters as present
from app.schemas.common import error_responses
from app.schemas.member import (
    MemberListResponse,
    MemberPasswordReset,
    MemberResponse,
    MemberStatusUpdate,
    SellerCreate,
)

router = APIRouter(prefix="/businesses/{business_id}/members", tags=["Business members"])


@router.get(
    "",
    response_model=MemberListResponse,
    summary="List staff of a business",
    description="Owner and sellers, all statuses. Permission `member:read` (owner).",
    responses=error_responses(401, 403, 404, 422),
)
def list_members(
    business_id: uuid.UUID, principal: CurrentPrincipal, service: MemberServiceDep
) -> MemberListResponse:
    return present.member_list_response(service.list_members(principal, business_id))


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=MemberResponse,
    summary="Create a seller account",
    description="Creates a new user with a temporary password and adds them as SELLER. The seller must "
    "change the password at first sign-in. Permission `member:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def create_seller(
    business_id: uuid.UUID,
    body: SellerCreate,
    principal: CurrentPrincipal,
    service: MemberServiceDep,
    response: Response,
) -> MemberResponse:
    member = service.create_seller(principal, business_id, body)
    response.headers["Location"] = f"/api/v1/businesses/{business_id}/members/{member.id}"
    return present.member_response(member)


@router.patch(
    "/{member_id}",
    response_model=MemberResponse,
    summary="Activate or deactivate a seller",
    description="Deactivated sellers immediately lose access to this business. The owner's membership "
    "cannot be changed. Permission `member:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def update_member_status(
    business_id: uuid.UUID,
    member_id: uuid.UUID,
    body: MemberStatusUpdate,
    principal: CurrentPrincipal,
    service: MemberServiceDep,
) -> MemberResponse:
    return present.member_response(service.update_status(principal, business_id, member_id, body.status))


@router.post(
    "/{member_id}/reset-password",
    response_model=MemberResponse,
    summary="Set a new temporary password for a seller",
    description="Ends all of the seller's sessions; the seller must change the password at next sign-in. "
    "Permission `member:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def reset_member_password(
    business_id: uuid.UUID,
    member_id: uuid.UUID,
    body: MemberPasswordReset,
    principal: CurrentPrincipal,
    service: MemberServiceDep,
) -> MemberResponse:
    member = service.reset_password(principal, business_id, member_id, body.temporary_password)
    return present.member_response(member)
