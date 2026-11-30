/**
 * Form schemas for Phase D. Rules mirror backend/app/schemas (auth.py, fields.py) and
 * app/core/passwords.py; the backend stays the final authority (its field errors are shown as-is).
 * "Repeat password" fields are client-only (approved) and are never sent to the backend.
 */
import { z } from "zod";

import type { MessageKey } from "@/lib/i18n/translate";
import { existingPasswordSchema, newPasswordSchema, passwordProblem } from "@/lib/validation/password";
import { loginPhoneSchema, normalizeLoginPhone, signInPhoneSchema } from "@/lib/validation/phone";

const key = (k: MessageKey) => k;

/** Backend FullName: whitespace collapsed, 2–120 characters (Python counts code points). */
export const fullNameSchema = z
  .string()
  .transform((value) => value.split(/\s+/).filter(Boolean).join(" "))
  .superRefine((value, ctx) => {
    const length = Array.from(value).length;
    if (length === 0) ctx.addIssue({ code: "custom", message: key("validation.required") });
    else if (length < 2 || length > 120) ctx.addIssue({ code: "custom", message: key("validation.fullName.length") });
  });

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Backend Email: optional; "" clears it; validated by EmailStr; stored lower-case. */
export const optionalEmailSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    if (value === "") return;
    if (value.length > 254) ctx.addIssue({ code: "custom", message: key("validation.email.tooLong") });
    else if (!EMAIL_PATTERN.test(value)) ctx.addIssue({ code: "custom", message: key("validation.email.format") });
  });

// ------------------------------------------------------------------------------------ sign in

export const loginSchema = z.object({
  phone: signInPhoneSchema,
  password: existingPasswordSchema,
});
export type LoginForm = z.input<typeof loginSchema>;
export type LoginValues = z.output<typeof loginSchema>;

// ------------------------------------------------------------------------------------ sign up

export const registerSchema = z
  .object({
    full_name: fullNameSchema,
    phone: loginPhoneSchema,
    password: newPasswordSchema,
    password_repeat: z.string(),
  })
  // Cross-field rules run once every field is valid on its own (Zod skips them while fields have errors).
  .superRefine((values, ctx) => {
    const problem = passwordProblem(values.password, values.phone);
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
    if (values.password_repeat !== values.password) {
      ctx.addIssue({ code: "custom", path: ["password_repeat"], message: key("validation.password.mismatch") });
    }
  });
export type RegisterForm = z.input<typeof registerSchema>;
export type RegisterValues = z.output<typeof registerSchema>;

// ------------------------------------------------------------------------------------ password change

/** Used for the forced change (current = temporary password) and the regular change. */
export function changePasswordSchema(phone: string | undefined) {
  return z
    .object({
      current_password: existingPasswordSchema,
      new_password: newPasswordSchema,
      new_password_repeat: z.string(),
    })
    // Cross-field rules (phone digits, same as current, repeat) run once each field is valid.
    .superRefine((values, ctx) => {
      const problem = passwordProblem(values.new_password, phone ? normalizeLoginPhone(phone) : null);
      if (problem) ctx.addIssue({ code: "custom", path: ["new_password"], message: problem });
      else if (values.current_password !== "" && values.new_password === values.current_password) {
        ctx.addIssue({ code: "custom", path: ["new_password"], message: key("validation.password.sameAsCurrent") });
      }
      if (values.new_password_repeat !== values.new_password) {
        ctx.addIssue({ code: "custom", path: ["new_password_repeat"], message: key("validation.password.mismatch") });
      }
    });
}
export type ChangePasswordForm = z.input<ReturnType<typeof changePasswordSchema>>;

// ------------------------------------------------------------------------------------ profile

export const profileSchema = z.object({
  full_name: fullNameSchema,
  email: optionalEmailSchema,
  preferred_language: z.enum(["tg", "ru", "en"]),
});
export type ProfileForm = z.input<typeof profileSchema>;
export type ProfileValues = z.output<typeof profileSchema>;
