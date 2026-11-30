import type { ApiError } from "@/lib/api/errors";

import { isMessageKey, type Translate } from "./translate";

/**
 * User-facing text for an API error, in the current language.
 * Order: translated text for the error code → the backend's own message (English) → generic text.
 */
export function errorMessage(error: ApiError, t: Translate): string {
  if (error.code === "ACCOUNT_TEMPORARILY_LOCKED") {
    // Retry-After is readable same-origin (dev proxy) or via the backend's CORS expose list; if it is
    // missing, the backend text already has minutes.
    if (error.retryAfterSeconds === null) return error.message;
    return t("errors.ACCOUNT_TEMPORARILY_LOCKED", { minutes: Math.max(1, Math.ceil(error.retryAfterSeconds / 60)) });
  }
  const key = `errors.${error.code}`;
  if (isMessageKey(key)) return t(key);
  return error.message || t("errors.CLIENT_UNEXPECTED_RESPONSE");
}

/** A field message from Zod (a message key) or from the backend (plain text, English). */
export function fieldMessage(message: string, t: Translate): string {
  return isMessageKey(message) ? t(message) : message;
}
