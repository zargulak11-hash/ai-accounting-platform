/**
 * Product form rules — mirror backend/app/schemas/product.py + money.py (origin/zarina b96a5a6, contract §3, §7):
 *  - name: whitespace collapsed, 2–200 characters; may repeat across products;
 *  - description: ends trimmed (inner line breaks kept), ≤ 2000 characters, "" = none;
 *  - SKU: ends trimmed, ≤ 64 of `0-9 A-Z a-z - _ . /`, no spaces, "" = none (uniqueness: backend, 409);
 *  - unit: a code from GET /product-units (the select only offers those);
 *  - prices: decimal strings, ≥ 0, ≤ 15 integer digits; selling ≤ 2 decimals (required), purchase ≤ 4 (optional);
 *  - barcodes (create only): ≤ 10, ends trimmed, `^[!-~]{1,64}$` (printable ASCII, no spaces), no repeats.
 * Values stay strings throughout; the backend remains the final authority and its field errors are shown too.
 */
import { z } from "zod";

import { amountProblem, normalizeAmountInput } from "@/lib/format/money";
import type { MessageKey } from "@/lib/i18n/translate";

const key = (k: MessageKey) => k;
const collapse = (value: string) => value.split(/\s+/).filter(Boolean).join(" ");
/** Python's len() counts code points, as Array.from does. */
const length = (value: string) => Array.from(value).length;

export const MAX_BARCODES = 10;
export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 2000;
export const SKU_MAX = 64;
export const BARCODE_PATTERN = /^[!-~]{1,64}$/;
const SKU_PATTERN = /^[0-9A-Za-z\-_./]+$/;

/** A scanned/typed barcode → its trimmed form, or null when it does not match the backend format. */
export function cleanBarcode(raw: string): string | null {
  const value = raw.trim();
  return BARCODE_PATTERN.test(value) ? value : null;
}

function amountSchema(decimals: 2 | 4, required: boolean) {
  return z
    .string()
    .transform(normalizeAmountInput)
    .superRefine((value, ctx) => {
      if (value === "") {
        if (required) ctx.addIssue({ code: "custom", message: key("validation.required") });
        return;
      }
      const problem = amountProblem(value, decimals);
      if (problem === "format") ctx.addIssue({ code: "custom", message: key("validation.amount.format") });
      else if (problem === "tooLarge") ctx.addIssue({ code: "custom", message: key("validation.amount.tooLarge") });
      else if (problem === "decimals") {
        ctx.addIssue({
          code: "custom",
          message: key(decimals === 2 ? "validation.amount.decimals2" : "validation.amount.decimals4"),
        });
      }
    });
}

const productName = z
  .string()
  .transform(collapse)
  .superRefine((value, ctx) => {
    if (value === "") ctx.addIssue({ code: "custom", message: key("validation.required") });
    else if (length(value) < 2 || length(value) > NAME_MAX) {
      ctx.addIssue({ code: "custom", message: key("validation.productName.length") });
    }
  });

const description = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (length(value) > DESCRIPTION_MAX) ctx.addIssue({ code: "custom", message: key("validation.description.length") });
  });

const sku = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (value === "") return;
    if (length(value) > SKU_MAX || !SKU_PATTERN.test(value)) {
      ctx.addIssue({ code: "custom", message: key("validation.sku.format") });
    }
  });

const barcodeRow = z.object({
  value: z
    .string()
    .transform((value) => value.trim())
    .superRefine((value, ctx) => {
      // An empty row is simply ignored on submit.
      if (value !== "" && !BARCODE_PATTERN.test(value)) {
        ctx.addIssue({ code: "custom", message: key("validation.barcode.format") });
      }
    }),
});

export const productFormSchema = z
  .object({
    name: productName,
    description,
    sku,
    unit: z.string().min(1, key("validation.required")),
    /** "" = no category. */
    category_id: z.string(),
    selling_price: amountSchema(2, true),
    purchase_price: amountSchema(4, false),
    barcodes: z.array(barcodeRow),
  })
  .superRefine((values, ctx) => {
    const filled = values.barcodes.filter((row) => row.value !== "");
    if (filled.length > MAX_BARCODES) {
      ctx.addIssue({ code: "custom", path: ["barcodes"], message: key("validation.barcodes.max") });
    }
    const seen = new Set<string>();
    values.barcodes.forEach((row, index) => {
      if (row.value === "") return;
      // Barcodes are case-sensitive: "abc" and "ABC" are different codes.
      if (seen.has(row.value)) {
        ctx.addIssue({ code: "custom", path: ["barcodes", index, "value"], message: key("validation.barcode.duplicate") });
      }
      seen.add(row.value);
    });
  });

export type ProductForm = z.input<typeof productFormSchema>;
export type ProductValues = z.output<typeof productFormSchema>;

/** Fields the backend can name in `details[].field` → form paths (`barcodes.N` → row N). */
export function productFieldPath(field: string): keyof ProductForm | `barcodes.${number}.value` | null {
  const row = /^barcodes\.(\d+)$/.exec(field);
  if (row) return `barcodes.${Number.parseInt(row[1] ?? "0", 10)}.value`;
  if (field === "barcode") return "barcodes";
  const known: readonly (keyof ProductForm)[] = [
    "name",
    "description",
    "sku",
    "unit",
    "category_id",
    "selling_price",
    "purchase_price",
    "barcodes",
  ];
  return (known as readonly string[]).includes(field) ? (field as keyof ProductForm) : null;
}

/** Single barcode input on the product details page. */
export const barcodeInputSchema = z.object({
  barcode: z
    .string()
    .transform((value) => value.trim())
    .superRefine((value, ctx) => {
      if (value === "") ctx.addIssue({ code: "custom", message: key("validation.required") });
      else if (!BARCODE_PATTERN.test(value)) ctx.addIssue({ code: "custom", message: key("validation.barcode.format") });
    }),
});
export type BarcodeInputForm = z.input<typeof barcodeInputSchema>;
export type BarcodeInputValues = z.output<typeof barcodeInputSchema>;
