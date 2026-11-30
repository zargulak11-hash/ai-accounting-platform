import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useToast } from "@/components/ui/toast-context";
import { sessionEvents } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { queryKeys } from "@/lib/query-keys";

/**
 * Reacts to session signals from the API client:
 * - session ended → drop ALL cached server data (no data of the previous user stays in memory);
 *   the route guards then show the sign-in screen.
 * - password change required → reload /me so the guard opens "Set a new password".
 */
export function SessionWatcher() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();

  useEffect(
    () =>
      sessionEvents.subscribe((event) => {
        if (event.type === "ended") {
          queryClient.clear();
          if (event.reason !== "signed-out") toast.show({ tone: "warning", title: t("session.ended") });
        } else {
          void queryClient.invalidateQueries({ queryKey: queryKeys.me });
        }
      }),
    [queryClient, toast, t],
  );

  return null;
}
