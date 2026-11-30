/**
 * Sign-in phone numbers — mirrors backend `normalize_login_phone` (app/schemas/fields.py):
 * remove spaces, dashes, brackets and dots; a leading "00" becomes "+"; result must be E.164.
 */
import { z } from "zod";

import type { MessageKey } from "@/lib/i18n/translate";

const SEPARATORS = /[\s\-().]/g;
const E164 = /^\+[1-9][0-9]{7,14}$/;

export const DEFAULT_PHONE_PREFIX = "+992 ";

/** Returns the E.164 form, or null if the backend would reject the number. */
export function normalizeLoginPhone(value: string): string | null {
  let phone = value.replace(SEPARATORS, "");
  if (phone.startsWith("00")) phone = `+${phone.slice(2)}`;
  return E164.test(phone) ? phone : null;
}

const PHONE_FORMAT: MessageKey = "validation.phone.format";
const REQUIRED: MessageKey = "validation.required";

/** For registration and seller creation: validated and normalized to E.164. */
export const loginPhoneSchema = z
  .string()
  .trim()
  .min(1, REQUIRED)
  .transform((value, ctx) => {
    const phone = normalizeLoginPhone(value);
    if (phone === null) {
      ctx.addIssue({ code: "custom", message: PHONE_FORMAT });
      return z.NEVER;
    }
    return phone;
  });

/** For sign-in: the backend accepts any 1–32 characters and answers INVALID_CREDENTIALS itself. */
export const signInPhoneSchema = z.string().trim().min(1, REQUIRED).max(32, PHONE_FORMAT);
