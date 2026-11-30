/**
 * Staff endpoints (verified: backend/app/api/v1/members.py, commit 6b48899). Owner only.
 *   GET   /businesses/{id}/members                                member:read
 *   POST  /businesses/{id}/members                                member:manage, active business
 *   PATCH /businesses/{id}/members/{member_id}                    member:manage, active business
 *   POST  /businesses/{id}/members/{member_id}/reset-password     member:manage, active business
 *
 * Temporary passwords are sent only in the documented `temporary_password` field and are deliberately
 * NOT passed through TanStack mutations (whose variables live in the in-memory mutation cache).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import {
  http,
  type MemberListResponse,
  type MemberResponse,
  type MemberStatus,
  type SellerCreateRequest,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

const membersPath = (businessId: string) => `/businesses/${encodeURIComponent(businessId)}/members`;
const memberPath = (businessId: string, memberId: string) =>
  `${membersPath(businessId)}/${encodeURIComponent(memberId)}`;

export async function listMembers(businessId: string): Promise<MemberListResponse> {
  const response = await http.get<MemberListResponse>(membersPath(businessId));
  return response.data;
}

/** Pass `enabled: false` for roles without `member:read`, so no request that would answer 403 is sent. */
export function useMembers(businessId: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: queryKeys.businesses.members(businessId),
    queryFn: () => listMembers(businessId),
    enabled,
  });
}

export async function createSeller(businessId: string, body: SellerCreateRequest): Promise<MemberResponse> {
  const response = await http.post<MemberResponse>(membersPath(businessId), body);
  return response.data;
}

export async function updateMemberStatus(
  businessId: string,
  memberId: string,
  status: MemberStatus,
): Promise<MemberResponse> {
  const response = await http.patch<MemberResponse>(memberPath(businessId, memberId), { status });
  return response.data;
}

export async function resetMemberPassword(
  businessId: string,
  memberId: string,
  temporaryPassword: string,
): Promise<MemberResponse> {
  const response = await http.post<MemberResponse>(`${memberPath(businessId, memberId)}/reset-password`, {
    temporary_password: temporaryPassword,
  });
  return response.data;
}

/** Staff list and the Overview's staff cards share one query; keep it consistent after every change. */
export function useMembersCache(businessId: string) {
  const queryClient = useQueryClient();
  return {
    memberChanged: useCallback(
      (member: MemberResponse) => {
        const key = queryKeys.businesses.members(businessId);
        queryClient.setQueryData<MemberListResponse>(key, (list) =>
          list ? { ...list, items: list.items.map((item) => (item.id === member.id ? member : item)) } : list,
        );
        return queryClient.invalidateQueries({ queryKey: key });
      },
      [queryClient, businessId],
    ),
    membersChanged: useCallback(
      () => queryClient.invalidateQueries({ queryKey: queryKeys.businesses.members(businessId) }),
      [queryClient, businessId],
    ),
  };
}
