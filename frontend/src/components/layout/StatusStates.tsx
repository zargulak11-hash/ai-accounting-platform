import { Compass, Lock, SearchX } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { toApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

export function NotFoundState() {
  const { t } = useI18n();
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        icon={Compass}
        title={t("state.notFound.title")}
        description={t("state.notFound.description")}
        action={
          <Link to={paths.home} className={buttonClasses({ variant: "secondary" })}>
            {t("state.notFound.action")}
          </Link>
        }
      />
    </Card>
  );
}

export function BusinessNotFoundState() {
  const { t } = useI18n();
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        icon={SearchX}
        title={t("state.businessNotFound.title")}
        description={t("state.businessNotFound.description")}
        action={
          <Link to={paths.businesses} className={buttonClasses({ variant: "secondary" })}>
            {t("nav.businesses")}
          </Link>
        }
      />
    </Card>
  );
}

export function ForbiddenState() {
  const { t } = useI18n();
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState icon={Lock} title={t("state.forbidden.title")} description={t("state.forbidden.description")} />
    </Card>
  );
}

export function LoadFailedState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-xl py-10">
      <ErrorAlert
        error={toApiError(error)}
        title={t("state.loadFailed.title")}
        action={
          <Button size="sm" variant="secondary" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        }
      />
    </div>
  );
}
