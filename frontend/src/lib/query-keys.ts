import type { BusinessListParams, CatalogStatusFilter, ProductListParams } from "@/lib/api/types";

/** TanStack Query keys. Everything is cleared when the session ends. */
export const queryKeys = {
  me: ["me"] as const,
  businesses: {
    all: ["businesses"] as const,
    lists: ["businesses", "list"] as const,
    list: (params: BusinessListParams) => ["businesses", "list", params] as const,
    /** Prefix of a business's detail, settings, members and catalog. */
    detail: (businessId: string) => ["businesses", businessId] as const,
    settings: (businessId: string) => ["businesses", businessId, "settings"] as const,
    members: (businessId: string) => ["businesses", businessId, "members"] as const,
    /** Module 02: prefix of every category list of a business. */
    categories: (businessId: string) => ["businesses", businessId, "categories"] as const,
    categoryList: (businessId: string, status: CatalogStatusFilter) =>
      ["businesses", businessId, "categories", status] as const,
    /** Module 02: prefix of product lists, details and barcode lookups of a business. */
    products: (businessId: string) => ["businesses", businessId, "products"] as const,
    productLists: (businessId: string) => ["businesses", businessId, "products", "list"] as const,
    productList: (businessId: string, params: ProductListParams) =>
      ["businesses", businessId, "products", "list", params] as const,
    product: (businessId: string, productId: string) =>
      ["businesses", businessId, "products", "detail", productId] as const,
    productLookup: (businessId: string, barcode: string) =>
      ["businesses", businessId, "products", "lookup", barcode] as const,
  },
  /** Module 02: fixed reference list, not per business. */
  productUnits: ["product-units"] as const,
};
