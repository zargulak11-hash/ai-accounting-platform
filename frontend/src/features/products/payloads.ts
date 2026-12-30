/**
 * Request bodies built strictly from the documented fields (unknown fields → 422 on the backend).
 * Money values are passed through as the strings the form produced — never through Number()/parseFloat().
 */
import type { ProductCreateRequest, ProductResponse, ProductUpdateRequest, UnitCode } from "@/lib/api/types";
import { sameAmount } from "@/lib/format/money";

import type { ProductForm, ProductValues } from "./schemas";

export const DEFAULT_UNIT: UnitCode = "pcs";

export function emptyProductForm(barcode?: string): ProductForm {
  return {
    name: "",
    description: "",
    sku: "",
    unit: DEFAULT_UNIT,
    category_id: "",
    selling_price: "",
    purchase_price: "",
    barcodes: barcode ? [{ value: barcode }] : [],
  };
}

/** The form's view of a stored product (null → ""). Barcodes are managed on the details page, not in edit. */
export function productFormValues(product: ProductResponse): ProductForm {
  return {
    name: product.name,
    description: product.description ?? "",
    sku: product.sku ?? "",
    unit: product.unit,
    category_id: product.category?.id ?? "",
    selling_price: product.selling_price,
    purchase_price: product.purchase_price ?? "",
    barcodes: [],
  };
}

/**
 * POST {b}/products: name, unit and selling price always; optional fields only when filled in; the purchase
 * price only for callers allowed to see it.
 */
export function createProductPayload(values: ProductValues, { canSeeCost }: { canSeeCost: boolean }): ProductCreateRequest {
  const body: ProductCreateRequest = {
    name: values.name,
    unit: values.unit as UnitCode,
    selling_price: values.selling_price,
  };
  if (values.description !== "") body.description = values.description;
  if (values.sku !== "") body.sku = values.sku;
  if (values.category_id !== "") body.category_id = values.category_id;
  if (canSeeCost && values.purchase_price !== "") body.purchase_price = values.purchase_price;
  const barcodes = values.barcodes.map((row) => row.value).filter((value) => value !== "");
  if (barcodes.length > 0) body.barcodes = barcodes;
  return body;
}

/**
 * PATCH {b}/products/{id}: only fields that differ from the stored product; a cleared optional field is sent as
 * null. Prices are compared as decimals ("7" equals "7.00"), without floats. Always carries `version`.
 * Returns null when nothing changed.
 */
export function updateProductPayload(
  product: ProductResponse,
  values: ProductValues,
  { canSeeCost }: { canSeeCost: boolean },
): ProductUpdateRequest | null {
  const body: ProductUpdateRequest = {};
  if (values.name !== product.name) body.name = values.name;
  if (values.description !== (product.description ?? "")) {
    body.description = values.description === "" ? null : values.description;
  }
  if (values.sku !== (product.sku ?? "")) body.sku = values.sku === "" ? null : values.sku;
  if (values.unit !== product.unit) body.unit = values.unit as UnitCode;
  if (values.category_id !== (product.category?.id ?? "")) {
    body.category_id = values.category_id === "" ? null : values.category_id;
  }
  if (!sameAmount(values.selling_price, product.selling_price)) body.selling_price = values.selling_price;
  if (canSeeCost) {
    const stored = product.purchase_price;
    if (values.purchase_price === "") {
      if (stored !== null) body.purchase_price = null;
    } else if (stored === null || !sameAmount(values.purchase_price, stored)) {
      body.purchase_price = values.purchase_price;
    }
  }
  if (Object.keys(body).length === 0) return null;
  return { ...body, version: product.version };
}
