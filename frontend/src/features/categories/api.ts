/**
 * Product categories (verified: backend/app/api/v1/product_categories.py, origin/zarina b96a5a6).
 *   GET   /businesses/{id}/product-categories?status=active|deactivated|all   product:read (owner, seller)
 *   POST  /businesses/{id}/product-categories                                product:manage, active business → 201
 *   PATCH /businesses/{id}/product-categories/{category_id}                  product:manage { name, version? }
 *   POST  /businesses/{id}/product-categories/{category_id}/deactivate       product:manage, no body
 *   POST  /businesses/{id}/product-categories/{category_id}/restore          product:manage, no body
 *
 * There is no GET for a single category: edit from the list (status=all). The list is not paginated.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import {
  http,
  type CatalogStatusFilter,
  type CategoryCreateRequest,
  type CategoryListResponse,
  type CategoryResponse,
  type CategoryUpdateRequest,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

const categoriesPath = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}/product-categories`;
const categoryPath = (businessId: string, categoryId: string) =>
  `${categoriesPath(businessId)}/${encodeURIComponent(categoryId)}`;

export async function listCategories(businessId: string, status: CatalogStatusFilter): Promise<CategoryListResponse> {
  const response = await http.get<CategoryListResponse>(categoriesPath(businessId), { params: { status } });
  return response.data;
}

export function useCategories(businessId: string, status: CatalogStatusFilter) {
  return useQuery({
    queryKey: queryKeys.businesses.categoryList(businessId, status),
    queryFn: () => listCategories(businessId, status),
  });
}

/**
 * Every category of the shop by id (status=all). A product's embedded category carries no status; this map is
 * the only way to know whether it has been deactivated (contract §3).
 */
export function useCategoryIndex(businessId: string) {
  const query = useCategories(businessId, "all");
  const index = useMemo(
    () => new Map((query.data?.items ?? []).map((category) => [category.id, category])),
    [query.data],
  );
  return { query, index };
}

export async function createCategory(businessId: string, body: CategoryCreateRequest): Promise<CategoryResponse> {
  const response = await http.post<CategoryResponse>(categoriesPath(businessId), body);
  return response.data;
}

export async function renameCategory(
  businessId: string,
  categoryId: string,
  body: CategoryUpdateRequest,
): Promise<CategoryResponse> {
  const response = await http.patch<CategoryResponse>(categoryPath(businessId, categoryId), body);
  return response.data;
}

export async function deactivateCategory(businessId: string, categoryId: string): Promise<CategoryResponse> {
  const response = await http.post<CategoryResponse>(`${categoryPath(businessId, categoryId)}/deactivate`);
  return response.data;
}

export async function restoreCategory(businessId: string, categoryId: string): Promise<CategoryResponse> {
  const response = await http.post<CategoryResponse>(`${categoryPath(businessId, categoryId)}/restore`);
  return response.data;
}

/**
 * Category changes show up in category lists and in products (embedded category name, list filter), so both
 * are refreshed after every category write.
 */
export function useCategoriesCache(businessId: string) {
  const queryClient = useQueryClient();
  return {
    categoriesChanged: useCallback(
      () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.businesses.categories(businessId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.businesses.products(businessId) }),
        ]),
      [queryClient, businessId],
    ),
  };
}
