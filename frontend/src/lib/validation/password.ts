/**
 * Password policy — mirrors backend `password_problem` (app/core/passwords.py), in the same order:
 * 8–128 characters, no leading/trailing spaces, at least 3 distinct characters,
 * not the (end of the) phone number. The backend remains the final authority (422 WEAK_PASSWORD).
 */
import { z } from "zod";

import type { MessageKey } from "@/lib/i18n/translate";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
/** Transport limit of the backend `Password` field type (before the policy is applied). */
export const PASSWORD_FIELD_MAX_LENGTH = 256;

/** Python `len()` counts code points, so do we. */
const length = (value: string) => Array.from(value).length;

export function passwordProblem(password: string, phone?: string | null): MessageKey | null {
  if (length(password) < PASSWORD_MIN_LENGTH) return "validation.password.tooShort";
  if (length(password) > PASSWORD_MAX_LENGTH) return "validation.password.tooLong";
  if (password.trim() !== password || password.trim() === "") return "validation.password.spaces";
  if (new Set(password).size < 3) return "validation.password.tooSimple";
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (digits.endsWith(password)) return "validation.password.isPhone";
  }
  return null;
}

/** New password field (register, change password, seller temporary password). */
export const newPasswordSchema = z.string().superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

/** Existing password field (sign-in, current password): only presence and transport size. */
export const existingPasswordSchema = z
  .string()
  .min(1, "validation.required" satisfies MessageKey)
  .max(PASSWORD_FIELD_MAX_LENGTH, "validation.password.tooLong" satisfies MessageKey);
