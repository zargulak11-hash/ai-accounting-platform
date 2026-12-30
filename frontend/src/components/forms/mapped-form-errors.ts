import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import type { ApiError } from "@/lib/api/errors";
import { isMessageKey } from "@/lib/i18n/translate";

/**
 * Like `applyApiFieldErrors`, for forms whose field names differ from the backend's `details[].field`
 * (e.g. `barcodes.0` → the field-array row `barcodes.0.value`). `mapField` returns the form path, or null for
 * fields the form does not show (those — and `field: "request"` — are left to the form-level alert).
 *
 * When the error has a translated `errors.<CODE>` text (DUPLICATE_SKU, CATEGORY_DEACTIVATED, …), the field shows
 * that text in the interface language instead of the backend's English detail.
 * Returns true when at least one field received a message.
 */
export function applyMappedApiFieldErrors<T extends FieldValues>(
  error: ApiError,
  setError: UseFormSetError<T>,
  mapField: (field: string) => Path<T> | null,
): boolean {
  const codeKey = `errors.${error.code}`;
  const translated = error.code !== "VALIDATION_ERROR" && isMessageKey(codeKey) ? codeKey : null;
  let applied = false;
  for (const [field, message] of Object.entries(error.fieldErrors())) {
    const path = mapField(field);
    if (path === null) continue;
    setError(path, { type: "server", message: translated ?? message }, { shouldFocus: !applied });
    applied = true;
  }
  return applied;
}
