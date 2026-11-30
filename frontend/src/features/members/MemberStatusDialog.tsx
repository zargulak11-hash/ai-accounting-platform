import { useMutation } from "@tanstack/react-query";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { toApiError } from "@/lib/api/errors";
import type { MemberResponse, MemberStatus } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";

import { updateMemberStatus, useMembersCache } from "./api";

/**
 * PATCH /businesses/{id}/members/{member_id} { status } → 200 MemberResponse.
 * Deactivation removes access immediately and ends the seller's sessions — unless the seller also
 * belongs to another business (backend: sessions are only revoked when they work only here).
 * Errors: 409 OWNER_MEMBER_IMMUTABLE, 404, 409 BUSINESS_DEACTIVATED.
 */
export function MemberStatusDialog({
  businessId,
  change,
  onClose,
}: {
  businessId: string;
  change: { member: MemberResponse; status: MemberStatus } | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const membersCache = useMembersCache(businessId);
  const businessCache = useBusinessCache();
  const mutation = useMutation({
    mutationFn: ({ memberId, status }: { memberId: string; status: MemberStatus }) =>
      updateMemberStatus(businessId, memberId, status),
    onSuccess: async (updated) => {
      toast.show({
        tone: "success",
        title: t(updated.status === "active" ? "staff.activate.done" : "staff.deactivate.done", {
          name: updated.full_name,
        }),
      });
      close();
      await membersCache.memberChanged(updated);
    },
    onError: async (error) => {
      const code = toApiError(error).code;
      if (code === "BUSINESS_DEACTIVATED") await businessCache.businessChanged(businessId);
      if (code === "NOT_FOUND" || code === "OWNER_MEMBER_IMMUTABLE") await membersCache.membersChanged();
    },
  });

  const close = () => {
    mutation.reset();
    onClose();
  };

  const deactivating = change?.status === "deactivated";
  const name = change?.member.full_name ?? "";
  return (
    <ConfirmDialog
      open={change !== null}
      onClose={close}
      onConfirm={() => {
        if (change) mutation.mutate({ memberId: change.member.id, status: change.status });
      }}
      tone={deactivating ? "danger" : "default"}
      title={t(deactivating ? "staff.deactivate.title" : "staff.activate.title", { name })}
      description={t(deactivating ? "staff.deactivate.description" : "staff.activate.description", { name })}
      confirmLabel={t(deactivating ? "staff.deactivate.confirm" : "staff.activate.confirm")}
      loading={mutation.isPending}
    >
      {mutation.isError ? <ErrorAlert error={toApiError(mutation.error)} /> : null}
    </ConfirmDialog>
  );
}
