import { describe, expect, it } from "vitest";

import { product } from "@/test/fixtures";

import { createProductPayload, emptyProductForm, productFormValues, updateProductPayload } from "./payloads";
import { barcodeInputSchema, cleanBarcode, productFieldPath, productFormSchema, type ProductForm } from "./schemas";

function parse(form: Partial<ProductForm>) {
  return productFormSchema.safeParse({ ...emptyProductForm(), name: "Bread", selling_price: "3", ...form });
}
function issues(form: Partial<ProductForm>) {
  const result = parse(form);
  return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`);
}

describe("product form schema (mirrors the backend rules)", () => {
  it("accepts the minimal product and normalizes values without changing their type", () => {
    const result = parse({ name: "  Fresh   bread ", selling_price: " 3,5 " });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.name).toBe("Fresh bread");
    expect(result.data.selling_price).toBe("3.5");
    expect(typeof result.data.selling_price).toBe("string");
  });

  it("requires a 2–200 character name", () => {
    expect(issues({ name: "  " })).toContain("name:validation.required");
    expect(issues({ name: "A" })).toContain("name:validation.productName.length");
    expect(issues({ name: "x".repeat(201) })).toContain("name:validation.productName.length");
  });

  it("checks price precision: selling ≤ 2 decimals, purchase ≤ 4", () => {
    expect(issues({ selling_price: "" })).toContain("selling_price:validation.required");
    expect(issues({ selling_price: "7.555" })).toContain("selling_price:validation.amount.decimals2");
    expect(issues({ selling_price: "-1" })).toContain("selling_price:validation.amount.format");
    expect(issues({ purchase_price: "5.1234" })).toEqual([]);
    expect(issues({ purchase_price: "5.12345" })).toContain("purchase_price:validation.amount.decimals4");
    expect(issues({ selling_price: "0" })).toEqual([]);
  });

  it("checks the SKU format", () => {
    expect(issues({ sku: "COLA-05_a./b" })).toEqual([]);
    expect(issues({ sku: "COLA 05" })).toContain("sku:validation.sku.format");
    expect(issues({ sku: "x".repeat(65) })).toContain("sku:validation.sku.format");
  });

  it("checks barcodes: printable ASCII, no spaces, no repeats, at most 10", () => {
    expect(issues({ barcodes: [{ value: " 4870001234567 " }, { value: "A/B?1%" }] })).toEqual([]);
    expect(issues({ barcodes: [{ value: "12 34" }] })).toContain("barcodes.0.value:validation.barcode.format");
    expect(issues({ barcodes: [{ value: "штрих" }] })).toContain("barcodes.0.value:validation.barcode.format");
    expect(issues({ barcodes: [{ value: "123" }, { value: "123" }] })).toContain(
      "barcodes.1.value:validation.barcode.duplicate",
    );
    // Case-sensitive: different codes.
    expect(issues({ barcodes: [{ value: "abc" }, { value: "ABC" }] })).toEqual([]);
    const eleven = Array.from({ length: 11 }, (_, i) => ({ value: `code-${String(i)}` }));
    expect(issues({ barcodes: eleven })).toContain("barcodes:validation.barcodes.max");
  });

  it("cleans scanned codes for lookup and the add-barcode field", () => {
    expect(cleanBarcode("  4870001234567\t")).toBe("4870001234567");
    expect(cleanBarcode("12 34")).toBeNull();
    expect(cleanBarcode("x".repeat(65))).toBeNull();
    expect(barcodeInputSchema.safeParse({ barcode: "" }).success).toBe(false);
  });

  it("maps backend field paths onto the form", () => {
    expect(productFieldPath("barcodes.3")).toBe("barcodes.3.value");
    expect(productFieldPath("barcodes")).toBe("barcodes");
    expect(productFieldPath("sku")).toBe("sku");
    expect(productFieldPath("request")).toBeNull();
    expect(productFieldPath("version")).toBeNull();
  });
});

describe("product request bodies", () => {
  function values(form: Partial<ProductForm>) {
    const result = parse(form);
    if (!result.success) throw new Error("invalid form");
    return result.data;
  }

  it("create: only filled fields, prices as the exact strings typed", () => {
    expect(createProductPayload(values({ name: "Bread", selling_price: "3" }), { canSeeCost: true })).toEqual({
      name: "Bread",
      unit: "pcs",
      selling_price: "3",
    });
    const body = createProductPayload(
      values({
        name: "Water",
        sku: "W-1",
        category_id: "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d",
        selling_price: "7,50",
        purchase_price: "5.2000",
        barcodes: [{ value: "123" }, { value: "" }],
      }),
      { canSeeCost: true },
    );
    expect(body).toEqual({
      name: "Water",
      sku: "W-1",
      unit: "pcs",
      category_id: "0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d",
      selling_price: "7.50",
      purchase_price: "5.2000",
      barcodes: ["123"],
    });
  });

  it("create: never sends a purchase price for callers without product_cost:read", () => {
    const body = createProductPayload(values({ purchase_price: "5" }), { canSeeCost: false });
    expect(body).not.toHaveProperty("purchase_price");
  });

  it("update: nothing changed → null; prices compared as decimals", () => {
    const stored = product();
    expect(updateProductPayload(stored, values(productFormValues(stored)), { canSeeCost: true })).toBeNull();
    expect(updateProductPayload(stored, values({ ...productFormValues(stored), selling_price: "7" }), { canSeeCost: true })).toBeNull();
  });

  it("update: changed fields only, cleared optional fields as null, always the version", () => {
    const stored = product({ version: 4, description: "Old" });
    const body = updateProductPayload(
      stored,
      values({
        ...productFormValues(stored),
        selling_price: "7.50",
        description: "",
        sku: "",
        category_id: "",
        purchase_price: "",
      }),
      { canSeeCost: true },
    );
    expect(body).toEqual({
      selling_price: "7.50",
      description: null,
      sku: null,
      category_id: null,
      purchase_price: null,
      version: 4,
    });
  });

  it("update: never touches the purchase price without product_cost:read", () => {
    const stored = product({ purchase_price: null });
    const body = updateProductPayload(stored, values({ ...productFormValues(stored), name: "Renamed", purchase_price: "1" }), {
      canSeeCost: false,
    });
    expect(body).toEqual({ name: "Renamed", version: 1 });
  });
});
