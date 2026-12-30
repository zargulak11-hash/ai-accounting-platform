/**
 * Category name — mirrors backend CategoryCreate/CategoryUpdate (origin/zarina b96a5a6, contract §7.2):
 * whitespace collapsed, 2–100 characters, and the case-folded form must also fit 100 characters
 * ("ß" folds to "ss"). Uniqueness (case-insensitive, deactivated categories included) is the backend's 409.
 */
import { z } from "zod";

import type { MessageKey } from "@/lib/i18n/translate";

const key = (k: MessageKey) => k;
const collapse = (value: string) => value.split(/\s+/).filter(Boolean).join(" ");
const length = (value: string) => Array.from(value).length;

export const CATEGORY_NAME_MAX = 100;

/** Approximates Python's str.casefold() closely enough for the length check (ß → SS → ss, ﬁ → FI → fi). */
function folded(value: string): string {
  return value.toUpperCase().toLowerCase();
}

export const categorySchema = z.object({
  name: z
    .string()
    .transform(collapse)
    .superRefine((value, ctx) => {
      if (value === "") ctx.addIssue({ code: "custom", message: key("validation.required") });
      else if (length(value) < 2 || length(value) > CATEGORY_NAME_MAX) {
        ctx.addIssue({ code: "custom", message: key("validation.categoryName.length") });
      } else if (length(folded(value)) > CATEGORY_NAME_MAX) {
        ctx.addIssue({ code: "custom", message: key("validation.categoryName.folded") });
      }
    }),
});
export type CategoryForm = z.input<typeof categorySchema>;
export type CategoryValues = z.output<typeof categorySchema>;
