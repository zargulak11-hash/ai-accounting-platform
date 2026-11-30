import { TriangleAlert } from "lucide-react";
import { isRouteErrorResponse, useRouteError } from "react-router";

import { NotFoundState } from "@/components/layout/StatusStates";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useI18n } from "@/lib/i18n/context";

/** Last-resort error screen for render errors. Shows no technical details to the user. */
export function RouteErrorPage() {
  const { t } = useI18n();
  const error = useRouteError();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <main className="px-4 py-16">
        <NotFoundState />
      </main>
    );
  }

  return (
    <main className="px-4 py-16">
      <Card className="mx-auto max-w-xl">
        <EmptyState
          icon={TriangleAlert}
          title={t("state.crash.title")}
          description={t("state.crash.description")}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                window.location.reload();
              }}
            >
              {t("state.crash.reload")}
            </Button>
          }
        />
      </Card>
    </main>
  );
}
