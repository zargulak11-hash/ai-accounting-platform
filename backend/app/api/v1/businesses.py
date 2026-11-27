"""Business endpoints (/api/v1/businesses). All require a signed-in user (Bearer access token).

Authorization (membership + role permission) is enforced in the service layer.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import BusinessServiceDep, CurrentPrincipal
from app.api.v1 import presenters as present
from app.schemas.business import (
    BusinessCreate,
    BusinessListResponse,
    BusinessResponse,
    BusinessSettingsResponse,
    BusinessSettingsUpdate,
    BusinessSort,
    BusinessStatusFilter,
    BusinessUpdate,
)
from app.schemas.common import error_responses

router = APIRouter(prefix="/businesses", tags=["Businesses"])

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 25
MAX_SEARCH_LENGTH = 100


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=BusinessResponse,
    summary="Create a business",
    description="Creates a business and makes the caller its **owner**. Any signed-in user.",
    responses=error_responses(400, 401, 403, 409, 422),
)
def create_business(
    body: BusinessCreate, principal: CurrentPrincipal, service: BusinessServiceDep, response: Response
) -> BusinessResponse:
    access = service.create_business(principal, body)
    response.headers["Location"] = f"/api/v1/businesses/{access.business.id}"
    return present.business_response(access)


@router.get(
    "",
    response_model=BusinessListResponse,
    summary="List my businesses",
    description="Businesses where the caller has an ACTIVE membership.",
    responses=error_responses(401, 403, 422),
)
def list_businesses(
    principal: CurrentPrincipal,
    service: BusinessServiceDep,
    page: Annotated[int, Query(ge=1, description="1-based page number.")] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    q: Annotated[
        str | None, Query(max_length=MAX_SEARCH_LENGTH, description="Search in name/legal name.")
    ] = None,
    status_filter: Annotated[BusinessStatusFilter, Query(alias="status")] = BusinessStatusFilter.ACTIVE,
    sort: Annotated[
        BusinessSort, Query(description="Prefix `-` for descending.")
    ] = BusinessSort.CREATED_DESC,
) -> BusinessListResponse:
    page_result = service.list_businesses(
        principal, search=q, status=status_filter, sort=sort, page=page, page_size=page_size
    )
    return present.business_list_response(page_result)


@router.get(
    "/{business_id}",
    response_model=BusinessResponse,
    summary="Get a business",
    description="Permission `business:read` (owner, seller).",
    responses=error_responses(401, 403, 404, 422),
)
def get_business(
    business_id: uuid.UUID, principal: CurrentPrincipal, service: BusinessServiceDep
) -> BusinessResponse:
    return present.business_response(service.get_business(principal, business_id))


@router.patch(
    "/{business_id}",
    response_model=BusinessResponse,
    summary="Update a business",
    description="Partial update of identity data. Permission `business:update` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def update_business(
    business_id: uuid.UUID, body: BusinessUpdate, principal: CurrentPrincipal, service: BusinessServiceDep
) -> BusinessResponse:
    return present.business_response(service.update_business(principal, business_id, body))


@router.delete(
    "/{business_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Deactivate a business",
    description="Soft-deactivates the business (nothing is deleted; it can be restored). `confirm_name` must "
    "equal the business name. Permission `business:deactivate` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def deactivate_business(
    business_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: BusinessServiceDep,
    confirm_name: Annotated[str, Query(min_length=1, max_length=200, description="Type the business name.")],
) -> Response:
    service.deactivate_business(principal, business_id, confirm_name)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{business_id}/restore",
    response_model=BusinessResponse,
    summary="Restore a deactivated business",
    description="Permission `business:restore` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def restore_business(
    business_id: uuid.UUID, principal: CurrentPrincipal, service: BusinessServiceDep
) -> BusinessResponse:
    return present.business_response(service.restore_business(principal, business_id))


@router.get(
    "/{business_id}/settings",
    response_model=BusinessSettingsResponse,
    summary="Get business settings",
    description="Permission `business:read` (owner, seller).",
    responses=error_responses(401, 403, 404, 422),
)
def get_settings(
    business_id: uuid.UUID, principal: CurrentPrincipal, service: BusinessServiceDep
) -> BusinessSettingsResponse:
    return present.settings_response(service.get_settings(principal, business_id))


@router.patch(
    "/{business_id}/settings",
    response_model=BusinessSettingsResponse,
    summary="Update business settings",
    description="Partial update. Permission `business_settings:update` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def update_settings(
    business_id: uuid.UUID,
    body: BusinessSettingsUpdate,
    principal: CurrentPrincipal,
    service: BusinessServiceDep,
) -> BusinessSettingsResponse:
    return present.settings_response(service.update_settings(principal, business_id, body))
