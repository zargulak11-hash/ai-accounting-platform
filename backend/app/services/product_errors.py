"""Errors of Module 02 (Products & Barcodes) with stable codes for the frontend.

Messages may name a product of the SAME business (the caller can read it anyway); they never contain
data of another business.
"""

from app.core.errors import BusinessValidationError, ConflictError, NotFoundError
from app.models.product import MAX_BARCODES_PER_PRODUCT

# ----------------------------------------------------------------------------- not found (URL resources)


class ProductNotFoundError(NotFoundError):
    message = "Product not found."


class CategoryNotFoundError(NotFoundError):
    message = "Category not found."


class ProductBarcodeNotFoundError(NotFoundError):
    message = "This barcode is not attached to the product."


class BarcodeNotFoundError(NotFoundError):
    """Barcode lookup without a match — its own code so the UI can offer "create a product"."""

    code = "BARCODE_NOT_FOUND"
    message = "No product with this barcode was found in this business."


# ----------------------------------------------------------------------------- duplicates


class DuplicateBarcodeError(ConflictError):
    code = "DUPLICATE_BARCODE"

    def __init__(self, barcode: str, product_name: str | None, *, field: str) -> None:
        message = (
            f'Barcode {barcode} is already used by the product "{product_name}".'
            if product_name is not None
            else f"Barcode {barcode} is already used by another product."
        )
        super().__init__(
            message, details=[{"field": field, "message": "This barcode is already used in your shop."}]
        )


class DuplicateSkuError(ConflictError):
    code = "DUPLICATE_SKU"

    def __init__(self) -> None:
        super().__init__(
            "Another product already uses this SKU. Clear it on that product first, or choose another SKU.",
            details=[{"field": "sku", "message": "This SKU is already used in your shop."}],
        )


class DuplicateCategoryError(ConflictError):
    code = "DUPLICATE_CATEGORY"

    def __init__(self) -> None:
        super().__init__(
            "A category with this name already exists.",
            details=[{"field": "name", "message": "This category name is already used in your shop."}],
        )


# ----------------------------------------------------------------------------- lifecycle


class ProductAlreadyDeactivatedError(ConflictError):
    code = "PRODUCT_ALREADY_DEACTIVATED"
    message = "This product is already deactivated."


class ProductNotDeactivatedError(ConflictError):
    code = "PRODUCT_NOT_DEACTIVATED"
    message = "This product is active, so there is nothing to restore."


class CategoryAlreadyDeactivatedError(ConflictError):
    code = "CATEGORY_ALREADY_DEACTIVATED"
    message = "This category is already deactivated."


class CategoryNotDeactivatedError(ConflictError):
    code = "CATEGORY_NOT_DEACTIVATED"
    message = "This category is active, so there is nothing to restore."


class ProductUnitLockedError(ConflictError):
    code = "PRODUCT_UNIT_LOCKED"

    def __init__(self) -> None:
        super().__init__(
            "The unit of this product can no longer be changed because stock has already been recorded.",
            details=[{"field": "unit", "message": "The unit is locked."}],
        )


# ----------------------------------------------------------------------------- body validation


class CategoryAssignmentNotFoundError(BusinessValidationError):
    """``category_id`` in a request body is unknown or belongs to another business (same message)."""

    code = "CATEGORY_NOT_FOUND"

    def __init__(self) -> None:
        super().__init__(
            "The selected category was not found.",
            details=[{"field": "category_id", "message": "Choose a category of this shop."}],
        )


class CategoryDeactivatedError(BusinessValidationError):
    code = "CATEGORY_DEACTIVATED"

    def __init__(self) -> None:
        super().__init__(
            "The selected category is deactivated. Restore it or choose another category.",
            details=[{"field": "category_id", "message": "This category is deactivated."}],
        )


class TooManyBarcodesError(BusinessValidationError):
    code = "TOO_MANY_BARCODES"

    def __init__(self) -> None:
        super().__init__(
            f"A product can have at most {MAX_BARCODES_PER_PRODUCT} barcodes. Remove one first.",
            details=[{"field": "barcode", "message": "Too many barcodes."}],
        )
