"""Business errors of Module 01 with stable codes for the frontend."""

from app.core.errors import BusinessValidationError, ConflictError, NotFoundError

_FIELD_LABELS = {
    "tax_identification_number": "tax identification number",
    "registration_number": "registration number",
}


# ----------------------------------------------------------------------------- businesses


class DuplicateBusinessError(ConflictError):
    code = "DUPLICATE_BUSINESS"

    def __init__(self, field: str) -> None:
        label = _FIELD_LABELS.get(field, field)
        super().__init__(
            f"A business with this {label} is already registered in FINLEDIQ for this country. "
            "If it is your business, ask its owner to give you access.",
            details=[{"field": field, "message": f"This {label} is already in use in this country."}],
        )


class BusinessNotFoundError(NotFoundError):
    message = "Business not found."


class BusinessDeactivatedError(ConflictError):
    code = "BUSINESS_DEACTIVATED"
    message = "This business is deactivated and cannot be changed. Restore it first."


class BusinessAlreadyDeactivatedError(ConflictError):
    code = "BUSINESS_ALREADY_DEACTIVATED"
    message = "This business is already deactivated."


class BusinessNotDeactivatedError(ConflictError):
    code = "BUSINESS_NOT_DEACTIVATED"
    message = "This business is active, so there is nothing to restore."


class BaseCurrencyLockedError(ConflictError):
    code = "BASE_CURRENCY_LOCKED"

    def __init__(self) -> None:
        super().__init__(
            "The base currency cannot be changed after products have been added.",
            details=[
                {
                    "field": "base_currency",
                    "message": "The base currency is locked because this business already has products.",
                }
            ],
        )


class VersionConflictError(ConflictError):
    code = "VERSION_CONFLICT"
    message = "This information was changed by someone else. Reload and try again."


class ConfirmationMismatchError(BusinessValidationError):
    code = "CONFIRMATION_MISMATCH"

    def __init__(self) -> None:
        super().__init__(
            "To deactivate the business, type its name exactly as shown.",
            details=[{"field": "confirm_name", "message": "Does not match the business name."}],
        )


# ----------------------------------------------------------------------------- members


class MemberNotFoundError(NotFoundError):
    message = "Staff member not found."


class OwnerMemberImmutableError(ConflictError):
    code = "OWNER_MEMBER_IMMUTABLE"
    message = "The owner's access cannot be changed here. Owners change their own password in their profile."


class MemberHasOtherBusinessesError(ConflictError):
    code = "MEMBER_HAS_OTHER_BUSINESSES"
    message = "This person also works in another business, so their password cannot be reset from here."
