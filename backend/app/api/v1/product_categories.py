"""Product category endpoints (/api/v1/businesses/{business_id}/product-categories).

Read: `product:read` (owner, seller). Write: `product:manage` (owner). Enforced in the service layer.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentPrincipal, ProductCategoryServiceDep
from app.api.v1 import presenters as present
from app.schemas.common import error_responses
from app.schemas.product import (
    CategoryCreate,
    CategoryListResponse,
    CategoryResponse,
    CategoryUpdate,
    StatusFilter,
)

router = APIRouter(prefix="/businesses/{business_id}/product-categories", tags=["Product categories"])


@router.get(
    "",
    response_model=CategoryListResponse,
    summary="List product categories",
    description="Sorted by name, no pagination. Permission `product:read` (owner, seller).",
    responses=error_responses(401, 403, 404, 422),
)
def list_categories(
    business_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductCategoryServiceDep,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = StatusFilter.ACTIVE,
) -> CategoryListResponse:
    return present.category_list_response(service.list_categories(principal, business_id, status_filter))


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=CategoryResponse,
    summary="Create a product category",
    description="Names are unique per business (case-insensitive). Returns the new category in the body; "
    "there is no `Location` header because categories have no single-item GET. Permission `product:manage`.",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def create_category(
    business_id: uuid.UUID,
    body: CategoryCreate,
    principal: CurrentPrincipal,
    service: ProductCategoryServiceDep,
) -> CategoryResponse:
    return present.category_response(service.create_category(principal, business_id, body))


@router.patch(
    "/{category_id}",
    response_model=CategoryResponse,
    summary="Rename a product category",
    description="Permission `product:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def rename_category(
    business_id: uuid.UUID,
    category_id: uuid.UUID,
    body: CategoryUpdate,
    principal: CurrentPrincipal,
    service: ProductCategoryServiceDep,
) -> CategoryResponse:
    return present.category_response(service.rename_category(principal, business_id, category_id, body))


@router.post(
    "/{category_id}/deactivate",
    response_model=CategoryResponse,
    summary="Deactivate a product category",
    description="Products keep the category; it can no longer be assigned. Permission `product:manage`.",
    responses=error_responses(401, 403, 404, 409, 422),
)
def deactivate_category(
    business_id: uuid.UUID,
    category_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductCategoryServiceDep,
) -> CategoryResponse:
    return present.category_response(service.deactivate_category(principal, business_id, category_id))


@router.post(
    "/{category_id}/restore",
    response_model=CategoryResponse,
    summary="Restore a product category",
    description="Permission `product:manage` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def restore_category(
    business_id: uuid.UUID,
    category_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductCategoryServiceDep,
) -> CategoryResponse:
    return present.category_response(service.restore_category(principal, business_id, category_id))
