"""Product and barcode endpoints (/api/v1/businesses/{business_id}/products).

Read: `product:read` (owner, seller). Write: `product:manage` (owner). Purchase prices are returned only to
callers with `product_cost:read`. Authorization is enforced in the service layer.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentPrincipal, ProductServiceDep
from app.api.v1 import presenters as present
from app.schemas.common import error_responses
from app.schemas.product import (
    BarcodeCreate,
    ProductCreate,
    ProductListResponse,
    ProductResponse,
    ProductSort,
    ProductUpdate,
    StatusFilter,
    parse_barcode_query,
    parse_category_filter,
)

router = APIRouter(prefix="/businesses/{business_id}/products", tags=["Products"])

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 25
MAX_SEARCH_LENGTH = 100
# Raw input bound (surrounding whitespace allowed); the exact format is checked by parse_barcode_query.
MAX_LOOKUP_INPUT = 256


def _location(business_id: uuid.UUID, product_id: uuid.UUID) -> str:
    return f"/api/v1/businesses/{business_id}/products/{product_id}"


@router.get(
    "",
    response_model=ProductListResponse,
    summary="List and search products",
    description="`q` matches name (contains), SKU (prefix) or barcode (exact). Permission `product:read`.",
    responses=error_responses(401, 403, 404, 422),
)
def list_products(
    business_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
    page: Annotated[int, Query(ge=1, description="1-based page number.")] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
    q: Annotated[str | None, Query(max_length=MAX_SEARCH_LENGTH, description="Search text.")] = None,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = StatusFilter.ACTIVE,
    category_id: Annotated[
        str | None, Query(description='Category UUID, or "none" for products without a category.')
    ] = None,
    has_barcode: Annotated[bool | None, Query()] = None,
    sort: Annotated[ProductSort, Query(description="Prefix `-` for descending.")] = ProductSort.NAME_ASC,
) -> ProductListResponse:
    page_result = service.list_products(
        principal,
        business_id,
        search=q,
        status=status_filter,
        category=parse_category_filter(category_id),
        has_barcode=has_barcode,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    return present.product_list_response(page_result)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ProductResponse,
    summary="Create a product",
    description="Prices are decimal strings. Permission `product:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def create_product(
    business_id: uuid.UUID,
    body: ProductCreate,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
    response: Response,
) -> ProductResponse:
    result = service.create_product(principal, business_id, body)
    response.headers["Location"] = _location(business_id, result.product.id)
    return present.product_response(result)


# Declared before "/{product_id}" so "lookup" is never parsed as a product id.
@router.get(
    "/lookup",
    response_model=ProductResponse,
    summary="Find a product by barcode",
    description="Exact match within the business; deactivated products are returned with their status. "
    "Unknown barcode → 404 `BARCODE_NOT_FOUND`. Permission `product:read`.",
    responses=error_responses(401, 403, 404, 422),
)
def lookup_product(
    business_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
    barcode: Annotated[str, Query(min_length=1, max_length=MAX_LOOKUP_INPUT, description="Scanned code.")],
) -> ProductResponse:
    code = parse_barcode_query(barcode)
    return present.product_response(service.lookup_by_barcode(principal, business_id, code))


@router.get(
    "/{product_id}",
    response_model=ProductResponse,
    summary="Get a product",
    description="Permission `product:read` (owner, seller).",
    responses=error_responses(401, 403, 404, 422),
)
def get_product(
    business_id: uuid.UUID, product_id: uuid.UUID, principal: CurrentPrincipal, service: ProductServiceDep
) -> ProductResponse:
    return present.product_response(service.get_product(principal, business_id, product_id))


@router.patch(
    "/{product_id}",
    response_model=ProductResponse,
    summary="Update a product",
    description="Partial update; barcodes and status have their own endpoints. Permission `product:manage`.",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def update_product(
    business_id: uuid.UUID,
    product_id: uuid.UUID,
    body: ProductUpdate,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
) -> ProductResponse:
    return present.product_response(service.update_product(principal, business_id, product_id, body))


@router.post(
    "/{product_id}/deactivate",
    response_model=ProductResponse,
    summary="Deactivate a product",
    description="The product can no longer be sold; its barcodes and SKU stay reserved. Permission "
    "`product:manage` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def deactivate_product(
    business_id: uuid.UUID, product_id: uuid.UUID, principal: CurrentPrincipal, service: ProductServiceDep
) -> ProductResponse:
    return present.product_response(service.deactivate_product(principal, business_id, product_id))


@router.post(
    "/{product_id}/restore",
    response_model=ProductResponse,
    summary="Restore a deactivated product",
    description="Permission `product:manage` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def restore_product(
    business_id: uuid.UUID, product_id: uuid.UUID, principal: CurrentPrincipal, service: ProductServiceDep
) -> ProductResponse:
    return present.product_response(service.restore_product(principal, business_id, product_id))


@router.post(
    "/{product_id}/barcodes",
    status_code=status.HTTP_201_CREATED,
    response_model=ProductResponse,
    summary="Add a barcode to a product",
    description="Returns the whole product. Max 10 barcodes. Permission `product:manage` (owner).",
    responses=error_responses(400, 401, 403, 404, 409, 422),
)
def add_barcode(
    business_id: uuid.UUID,
    product_id: uuid.UUID,
    body: BarcodeCreate,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
    response: Response,
) -> ProductResponse:
    result = service.add_barcode(principal, business_id, product_id, body)
    response.headers["Location"] = _location(business_id, result.product.id)
    return present.product_response(result)


@router.delete(
    "/{product_id}/barcodes/{barcode_id}",
    response_model=ProductResponse,
    summary="Remove a barcode from a product",
    description="The code becomes free for another product. Returns the whole product. Permission "
    "`product:manage` (owner).",
    responses=error_responses(401, 403, 404, 409, 422),
)
def remove_barcode(
    business_id: uuid.UUID,
    product_id: uuid.UUID,
    barcode_id: uuid.UUID,
    principal: CurrentPrincipal,
    service: ProductServiceDep,
) -> ProductResponse:
    return present.product_response(service.remove_barcode(principal, business_id, product_id, barcode_id))
