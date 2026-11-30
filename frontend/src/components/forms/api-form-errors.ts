import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import type { ApiError } from "@/lib/api/errors";

/**
 * Puts backend field errors (`error.details[].field`) onto the matching form fields.
 * Returns true when at least one field received a message; otherwise the caller shows a form-level alert.
 */
export function applyApiFieldErrors<T extends FieldValues>(
  error: ApiError,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  const known = new Set<string>(fields);
  let applied = false;
  for (const [field, message] of Object.entries(error.fieldErrors())) {
    if (known.has(field)) {
      setError(field as Path<T>, { type: "server", message }, { shouldFocus: !applied });
      applied = true;
    }
  }
  return applied;
}
