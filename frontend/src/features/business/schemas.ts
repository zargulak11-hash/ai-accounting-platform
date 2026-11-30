/**
 * Business form schemas — mirror backend/app/schemas/fields.py + business.py (commit 6b48899):
 * whitespace collapsed; blank optional values mean "not set" (sent as null on update to clear);
 * name 2–200; legal name ≤255; registration/tax number ≤64 of letters, digits, space, "-./";
 * city ≤120; address ≤500; contact phone ≤32 of "+0-9 ()-." with ≥6 digits; email; web addresses
 * http(s) ≤2048 ("example.com" is accepted — the backend adds https://).
 * The backend remains the final authority; its field errors are shown as-is.
 */
import { z } from "zod";

import { optionalEmailSchema } from "@/features/auth/schemas";
import type { MessageKey } from "@/lib/i18n/translate";

const key = (k: MessageKey) => k;
const collapse = (value: string) => value.split(/\s+/).filter(Boolean).join(" ");
const length = (value: string) => Array.from(value).length;

const IDENTIFIER = /^[0-9A-Za-z \-./]+$/;
const CONTACT_PHONE = /^\+?[0-9 ()\-.]+$/;

function optionalText(max: number) {
  return z
    .string()
    .transform(collapse)
    .superRefine((value, ctx) => {
      if (length(value) > max) ctx.addIssue({ code: "custom", message: key("validation.tooLong") });
    });
}

const businessName = z
  .string()
  .transform(collapse)
  .superRefine((value, ctx) => {
    if (value === "") ctx.addIssue({ code: "custom", message: key("validation.required") });
    else if (length(value) < 2 || length(value) > 200) {
      ctx.addIssue({ code: "custom", message: key("validation.businessName.length") });
    }
  });

const identifier = z
  .string()
  .transform(collapse)
  .superRefine((value, ctx) => {
    if (value === "") return;
    if (length(value) > 64) ctx.addIssue({ code: "custom", message: key("validation.tooLong") });
    else if (!IDENTIFIER.test(value) || !/[0-9A-Za-z]/.test(value)) {
      ctx.addIssue({ code: "custom", message: key("validation.identifier") });
    }
  });

const contactPhone = z
  .string()
  .transform(collapse)
  .superRefine((value, ctx) => {
    if (value === "") return;
    const digits = value.replace(/\D/g, "").length;
    if (length(value) > 32) ctx.addIssue({ code: "custom", message: key("validation.tooLong") });
    else if (!CONTACT_PHONE.test(value) || digits < 6) {
      ctx.addIssue({ code: "custom", message: key("validation.contactPhone") });
    }
  });

/** Same acceptance rule as the backend's _check_url (scheme added when missing, http/https only). */
export function isAcceptableUrl(value: string): boolean {
  const candidate = value.includes("://") ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "" && candidate.length <= 2048;
  } catch {
    return false;
  }
}

const webAddress = z
  .string()
  .transform(collapse)
  .superRefine((value, ctx) => {
    if (value !== "" && !isAcceptableUrl(value)) ctx.addIssue({ code: "custom", message: key("validation.url") });
  });

/** Profile fields shared by "create" and "update". */
export const businessProfileSchema = z.object({
  name: businessName,
  legal_name: optionalText(255),
  registration_number: identifier,
  tax_identification_number: identifier,
  country_code: z.string().min(2, key("validation.required")),
  city: optionalText(120),
  address: optionalText(500),
  phone: contactPhone,
  email: optionalEmailSchema,
  website: webAddress,
  logo_url: webAddress,
});
export type BusinessProfileForm = z.input<typeof businessProfileSchema>;
export type BusinessProfileValues = z.output<typeof businessProfileSchema>;

export const PROFILE_FIELDS = [
  "name",
  "legal_name",
  "registration_number",
  "tax_identification_number",
  "country_code",
  "city",
  "address",
  "phone",
  "email",
  "website",
  "logo_url",
] as const satisfies readonly (keyof BusinessProfileForm)[];

/** Fields in the collapsible "More details" part of the create form. */
export const OPTIONAL_PROFILE_FIELDS = PROFILE_FIELDS.filter((field) => field !== "name");

export const createBusinessSchema = businessProfileSchema.extend({
  base_currency: z.string().min(3, key("validation.required")),
  timezone: z.string().min(1, key("validation.required")),
  language: z.enum(["tg", "ru", "en"]),
  date_format: z.enum(["DD.MM.YYYY", "YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]),
});
export type CreateBusinessForm = z.input<typeof createBusinessSchema>;
export type CreateBusinessValues = z.output<typeof createBusinessSchema>;

export const settingsSchema = z.object({
  base_currency: z.string().min(3, key("validation.required")),
  timezone: z.string().min(1, key("validation.required")),
  language: z.enum(["tg", "ru", "en"]),
  date_format: z.enum(["DD.MM.YYYY", "YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]),
});
export type SettingsForm = z.infer<typeof settingsSchema>;

/** Backend comparison for deactivation: whitespace collapsed, case-insensitive (casefold). */
export function confirmationMatches(typed: string, businessName: string): boolean {
  return collapse(typed).toLocaleLowerCase() === businessName.toLocaleLowerCase() && typed.trim() !== "";
}
