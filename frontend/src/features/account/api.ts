import { useQuery } from "@tanstack/react-query";

import { http, type MeResponse, type UpdateMeRequest } from "@/lib/api";
import { useIsAuthenticated } from "@/lib/auth/session";
import { queryKeys } from "@/lib/query-keys";

/** GET /me — current user and all memberships. Allowed during a forced password change. */
export async function getMe(): Promise<MeResponse> {
  const response = await http.get<MeResponse>("/me");
  return response.data;
}

export function useMe() {
  const isAuthenticated = useIsAuthenticated();
  return useQuery({ queryKey: queryKeys.me, queryFn: getMe, enabled: isAuthenticated });
}

/**
 * PATCH /me — partial update of full_name, email (null or "" clears it) and preferred_language.
 * The phone number cannot be changed. Blocked (403) while a password change is pending.
 */
export async function updateMe(body: UpdateMeRequest): Promise<MeResponse> {
  const response = await http.patch<MeResponse>("/me", body);
  return response.data;
}
