/**
 * Products & barcodes (verified: backend/app/api/v1/products.py, origin/zarina b96a5a6).
 *   GET    /businesses/{id}/products                                    product:read  (page, page_size, q, status,
 *                                                                                      category_id, has_barcode, sort)
 *   POST   /businesses/{id}/products                                    product:manage → 201
 *   GET    /businesses/{id}/products/lookup?barcode=                    product:read  (404 BARCODE_NOT_FOUND)
 *   GET    /businesses/{id}/products/{product_id}                       product:read
 *   PATCH  /businesses/{id}/products/{product_id}                       product:manage (changed fields + version)
 *   POST   /businesses/{id}/products/{product_id}/deactivate            product:manage, no body
 *   POST   /businesses/{id}/products/{product_id}/restore               product:manage, no body
 *   POST   /businesses/{id}/products/{product_id}/barcodes              product:manage { barcode } → 201 product
 *   DELETE /businesses/{id}/products/{product_id}/barcodes/{barcode_id} product:manage → 200 product
 *
 * Purchase price: the backend always returns `purchase_price: null` to callers without `product_cost:read`.
 * As a second line of defence the read hooks below also drop it for such callers BEFORE the data reaches the
 * query cache, so a seller's browser never holds a purchase price even if a response ever carried one.
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import {
  http,
  type BarcodeCreateRequest,
  type ProductCreateRequest,
  type ProductListParams,
  type ProductListResponse,
  type ProductResponse,
  type ProductUpdateRequest,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

const productsPath = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}/products`;
const productPath = (businessId: string, productId: string) =>
  `${productsPath(businessId)}/${encodeURIComponent(productId)}`;

// --------------------------------------------------------------------------------------- cost protection

/** The product without its purchase price (for callers without `product_cost:read`). */
export function withoutCost(product: ProductResponse): ProductResponse {
  return product.purchase_price === null ? product : { ...product, purchase_price: null };
}

function protect(product: ProductResponse, canSeeCost: boolean): ProductResponse {
  return canSeeCost ? product : withoutCost(product);
}

// --------------------------------------------------------------------------------------- requests

export async function listProducts(businessId: string, params: ProductListParams): Promise<ProductListResponse> {
  const response = await http.get<ProductListResponse>(productsPath(businessId), { params });
  return response.data;
}

export async function getProduct(businessId: string, productId: string): Promise<ProductResponse> {
  const response = await http.get<ProductResponse>(productPath(businessId, productId));
  return response.data;
}

/** Exact, case-sensitive match. Axios `params` URL-encodes the code. */
export async function lookupProductByBarcode(businessId: string, barcode: string): Promise<ProductResponse> {
  const response = await http.get<ProductResponse>(`${productsPath(businessId)}/lookup`, { params: { barcode } });
  return response.data;
}

export async function createProduct(businessId: string, body: ProductCreateRequest): Promise<ProductResponse> {
  const response = await http.post<ProductResponse>(productsPath(businessId), body);
  return response.data;
}

export async function updateProduct(
  businessId: string,
  productId: string,
  body: ProductUpdateRequest,
): Promise<ProductResponse> {
  const response = await http.patch<ProductResponse>(productPath(businessId, productId), body);
  return response.data;
}

export async function deactivateProduct(businessId: string, productId: string): Promise<ProductResponse> {
  const response = await http.post<ProductResponse>(`${productPath(businessId, productId)}/deactivate`);
  return response.data;
}

export async function restoreProduct(businessId: string, productId: string): Promise<ProductResponse> {
  const response = await http.post<ProductResponse>(`${productPath(businessId, productId)}/restore`);
  return response.data;
}

export async function addProductBarcode(
  businessId: string,
  productId: string,
  body: BarcodeCreateRequest,
): Promise<ProductResponse> {
  const response = await http.post<ProductResponse>(`${productPath(businessId, productId)}/barcodes`, body);
  return response.data;
}

export async function removeProductBarcode(
  businessId: string,
  productId: string,
  barcodeId: string,
): Promise<ProductResponse> {
  const response = await http.delete<ProductResponse>(
    `${productPath(businessId, productId)}/barcodes/${encodeURIComponent(barcodeId)}`,
  );
  return response.data;
}

// --------------------------------------------------------------------------------------- queries

export function useProductList(businessId: string, params: ProductListParams, { canSeeCost }: { canSeeCost: boolean }) {
  return useQuery({
    queryKey: queryKeys.businesses.productList(businessId, params),
    queryFn: async () => {
      const page = await listProducts(businessId, params);
      return canSeeCost ? page : { ...page, items: page.items.map(withoutCost) };
    },
    placeholderData: keepPreviousData,
  });
}

export function useProduct(businessId: string, productId: string, { canSeeCost }: { canSeeCost: boolean }) {
  return useQuery({
    queryKey: queryKeys.businesses.product(businessId, productId),
    queryFn: async () => protect(await getProduct(businessId, productId), canSeeCost),
  });
}

/** Imperative lookup for the scan field (each scan asks the server again). */
export function useBarcodeLookup(businessId: string, { canSeeCost }: { canSeeCost: boolean }) {
  const queryClient = useQueryClient();
  return useCallback(
    (barcode: string) =>
      queryClient.query({
        queryKey: queryKeys.businesses.productLookup(businessId, barcode),
        queryFn: async () => protect(await lookupProductByBarcode(businessId, barcode), canSeeCost),
        staleTime: 0,
      }),
    [queryClient, businessId, canSeeCost],
  );
}

// --------------------------------------------------------------------------------------- cache

/**
 * Every write returns the whole product: it replaces the cached detail (it carries the new `version`), and lists,
 * lookups and category counts (`product_count` = active products) are refreshed.
 */
export function useProductsCache(businessId: string, { canSeeCost }: { canSeeCost: boolean }) {
  const queryClient = useQueryClient();

  const refreshLists = useCallback(() => {
    // Old lookup results may show a stale status or price: drop them (the next scan asks the server).
    queryClient.removeQueries({ queryKey: [...queryKeys.businesses.products(businessId), "lookup"] });
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.businesses.productLists(businessId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.businesses.categories(businessId) }),
    ]);
  }, [queryClient, businessId]);

  return {
    productSaved: useCallback(
      (product: ProductResponse) => {
        queryClient.setQueryData(queryKeys.businesses.product(businessId, product.id), protect(product, canSeeCost));
        return refreshLists();
      },
      [queryClient, businessId, canSeeCost, refreshLists],
    ),
    /** The server reports the product changed or is gone (409 lifecycle conflict, 404): reload everything. */
    productChanged: useCallback(
      (productId: string) =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.businesses.product(businessId, productId) }),
          refreshLists(),
        ]),
      [queryClient, businessId, refreshLists],
    ),
  };
}
