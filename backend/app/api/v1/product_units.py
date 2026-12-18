"""Units of measure (/api/v1/product-units): fixed reference data, any signed-in user."""

from fastapi import APIRouter

from app.api.deps import CurrentPrincipal
from app.api.v1 import presenters as present
from app.schemas.common import error_responses
from app.schemas.product import UnitListResponse

router = APIRouter(prefix="/product-units", tags=["Products"])


@router.get(
    "",
    response_model=UnitListResponse,
    summary="List units of measure",
    description="Fixed list with stable codes, tg/ru/en labels and the allowed quantity precision.",
    responses=error_responses(401, 403),
)
def list_units(_principal: CurrentPrincipal) -> UnitListResponse:
    return present.unit_list_response()
