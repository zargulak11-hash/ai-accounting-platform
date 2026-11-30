/**
 * Business endpoints (verified: backend/app/api/v1/businesses.py, commit 6b48899).
 *   GET    /businesses                     list of own ACTIVE memberships (page, page_size, q, status, sort)
 *   POST   /businesses                     create (caller becomes owner)
 *   GET    /businesses/{id}                business:read
 *   PATCH  /businesses/{id}                business:update (+ business `version`)
 *   DELETE /businesses/{id}?confirm_name=  business:deactivate (soft) → 204
 *   POST   /businesses/{id}/restore        business:restore
 *   GET    /businesses/{id}/settings       business:read
 *   PATCH  /businesses/{id}/settings       business_settings:update (+ settings `version`)
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import {
  http,
  type BusinessCreateRequest,
  type BusinessListParams,
  type BusinessListResponse,
  type BusinessResponse,
  type BusinessSettingsResponse,
  type BusinessSettingsUpdateRequest,
  type BusinessUpdateRequest,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

const businessPath = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}`;

// --------------------------------------------------------------------------------------- reads

export async function listBusinesses(params: BusinessListParams): Promise<BusinessListResponse> {
  const response = await http.get<BusinessListResponse>("/businesses", { params });
  return response.data;
}

export function useBusinessList(params: BusinessListParams) {
  return useQuery({
    queryKey: queryKeys.businesses.list(params),
    queryFn: () => listBusinesses(params),
    placeholderData: keepPreviousData,
  });
}

export async function getBusiness(businessId: string): Promise<BusinessResponse> {
  const response = await http.get<BusinessResponse>(businessPath(businessId));
  return response.data;
}

export function useBusiness(businessId: string) {
  return useQuery({ queryKey: queryKeys.businesses.detail(businessId), queryFn: () => getBusiness(businessId) });
}

export async function getBusinessSettings(businessId: string): Promise<BusinessSettingsResponse> {
  const response = await http.get<BusinessSettingsResponse>(`${businessPath(businessId)}/settings`);
  return response.data;
}

export function useBusinessSettings(businessId: string) {
  return useQuery({
    queryKey: queryKeys.businesses.settings(businessId),
    queryFn: () => getBusinessSettings(businessId),
  });
}

// --------------------------------------------------------------------------------------- writes

export async function createBusiness(body: BusinessCreateRequest): Promise<BusinessResponse> {
  const response = await http.post<BusinessResponse>("/businesses", body);
  return response.data;
}

export async function updateBusiness(businessId: string, body: BusinessUpdateRequest): Promise<BusinessResponse> {
  const response = await http.patch<BusinessResponse>(businessPath(businessId), body);
  return response.data;
}

export async function updateBusinessSettings(
  businessId: string,
  body: BusinessSettingsUpdateRequest,
): Promise<BusinessSettingsResponse> {
  const response = await http.patch<BusinessSettingsResponse>(`${businessPath(businessId)}/settings`, body);
  return response.data;
}

export async function deactivateBusiness(businessId: string, confirmName: string): Promise<void> {
  await http.delete(businessPath(businessId), { params: { confirm_name: confirmName } });
}

export async function restoreBusiness(businessId: string): Promise<BusinessResponse> {
  const response = await http.post<BusinessResponse>(`${businessPath(businessId)}/restore`);
  return response.data;
}

// --------------------------------------------------------------------------------------- cache

/**
 * Keeps every cached view consistent after a change:
 * - the business detail (with my_permissions/version),
 * - business lists (name, city, currency, status appear there),
 * - /me (its memberships carry business_name and business_status).
 * Settings changes also refresh the detail (base_currency and timezone are part of BusinessResponse).
 */
export function useBusinessCache() {
  const queryClient = useQueryClient();

  const refreshListsAndMe = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.businesses.lists }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      ]),
    [queryClient],
  );

  return {
    businessSaved: useCallback(
      (business: BusinessResponse) => {
        queryClient.setQueryData(queryKeys.businesses.detail(business.id), business);
        return refreshListsAndMe();
      },
      [queryClient, refreshListsAndMe],
    ),
    settingsSaved: useCallback(
      (settings: BusinessSettingsResponse) => {
        queryClient.setQueryData(queryKeys.businesses.settings(settings.business_id), settings);
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.businesses.detail(settings.business_id), exact: true }),
          refreshListsAndMe(),
        ]);
      },
      [queryClient, refreshListsAndMe],
    ),
    /** After 204 deactivation, or when the server reports the business changed (409). */
    businessChanged: useCallback(
      (businessId: string) =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.businesses.detail(businessId) }),
          refreshListsAndMe(),
        ]),
      [queryClient, refreshListsAndMe],
    ),
  };
}
