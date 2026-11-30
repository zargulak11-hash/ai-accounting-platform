/**
 * Staff forms — mirror backend SellerCreate / MemberPasswordReset and the password policy
 * (8–128, no edge spaces, ≥3 distinct characters, not the end of the SELLER's phone number).
 */
import { z } from "zod";

import { fullNameSchema } from "@/features/auth/schemas";
import { newPasswordSchema, passwordProblem } from "@/lib/validation/password";
import { loginPhoneSchema, normalizeLoginPhone } from "@/lib/validation/phone";

export const sellerSchema = z
  .object({
    full_name: fullNameSchema,
    phone: loginPhoneSchema,
    preferred_language: z.enum(["tg", "ru", "en"]),
    temporary_password: newPasswordSchema,
  })
  // Runs once each field is valid on its own: the phone-number rule needs the normalized phone.
  .superRefine((values, ctx) => {
    const problem = passwordProblem(values.temporary_password, values.phone);
    if (problem) ctx.addIssue({ code: "custom", path: ["temporary_password"], message: problem });
  });
export type SellerForm = z.input<typeof sellerSchema>;
export type SellerValues = z.output<typeof sellerSchema>;

export function resetPasswordSchema(sellerPhone: string) {
  const phone = normalizeLoginPhone(sellerPhone) ?? sellerPhone;
  return z.object({ temporary_password: newPasswordSchema }).superRefine((values, ctx) => {
    const problem = passwordProblem(values.temporary_password, phone);
    if (problem) ctx.addIssue({ code: "custom", path: ["temporary_password"], message: problem });
  });
}
export type ResetPasswordForm = z.infer<ReturnType<typeof resetPasswordSchema>>;
