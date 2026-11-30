import { useMutation } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { useToast } from "@/components/ui/toast-context";
import { toApiError } from "@/lib/api/errors";
import { formatBusinessDate } from "@/lib/format/date";
import { useI18n } from "@/lib/i18n/context";

import { restoreBusiness, useBusinessCache } from "./api";
import { useBusinessAccess } from "./business-context";

/**
 * Shown on every page of a deactivated business. Owners (business:restore) can restore it here:
 * POST /businesses/{id}/restore → 200 BusinessResponse (409 BUSINESS_NOT_DEACTIVATED if already active).
 */
export function DeactivatedBanner() {
  const { t } = useI18n();
  const toast = useToast();
  const { business, isReadOnly, can } = useBusinessAccess();
  const cache = useBusinessCache();
  const restore = useMutation({
    mutationFn: () => restoreBusiness(business.id),
    onSuccess: async (restored) => {
      await cache.businessSaved(restored);
      toast.show({ tone: "success", title: t("business.restore.done") });
    },
    onError: (error) => {
      if (toApiError(error).code === "BUSINESS_NOT_DEACTIVATED") void cache.businessChanged(business.id);
    },
  });

  if (!isReadOnly) return null;

  const since = business.deactivated_at
    ? formatBusinessDate(business.deactivated_at, "DD.MM.YYYY", business.timezone)
    : null;

  return (
    <div className="mb-5 space-y-3">
      <Alert
        tone="warning"
        title={t("business.deactivated.title")}
        action={
          can("business:restore") ? (
            <Button
              variant="secondary"
              size="sm"
              loading={restore.isPending}
              leadingIcon={<RotateCcw className="size-3.5" aria-hidden />}
              onClick={() => {
                restore.mutate();
              }}
            >
              {t("business.restore.action")}
            </Button>
          ) : null
        }
      >
        {since ? t("business.deactivated.since", { date: since }) : t("business.deactivated.description")}
      </Alert>
      {restore.isError ? <ErrorAlert error={toApiError(restore.error)} /> : null}
    </div>
  );
}
