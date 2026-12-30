/**
 * Units (verified: backend/app/api/v1/product_units.py, origin/zarina b96a5a6).
 *   GET /product-units      any signed-in user · fixed list of 8 units with tg/ru/en labels
 *
 * The list never changes during a session, so it is cached for the whole session. Units cannot be created or
 * edited by anyone; the UI only displays them.
 */
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

import { http, type Language, type UnitListResponse, type UnitResponse } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { queryKeys } from "@/lib/query-keys";

export async function listProductUnits(): Promise<UnitListResponse> {
  const response = await http.get<UnitListResponse>("/product-units");
  return response.data;
}

export function useProductUnits() {
  return useQuery({
    queryKey: queryKeys.productUnits,
    queryFn: listProductUnits,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
}

/** The unit's label in the interface language, from the API; the code itself until the list has loaded. */
export function unitLabel(units: readonly UnitResponse[] | undefined, code: string, language: Language): string {
  const unit = units?.find((item) => item.code === code);
  return unit ? unit.labels[language] || unit.labels.en || code : code;
}

/** `label(code)` for the current language. */
export function useUnitLabel() {
  const { language } = useI18n();
  const units = useProductUnits();
  const items = units.data?.items;
  return useCallback((code: string) => unitLabel(items, code, language), [items, language]);
}
