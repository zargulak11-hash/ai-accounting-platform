import type { ReactNode } from "react";

import type { ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { errorMessage } from "@/lib/i18n/error-message";

import { Alert } from "./Alert";

/** Shows an API error in the current language, with the request ID for support when there is one. */
export function ErrorAlert({
  error,
  title,
  action,
  className,
}: {
  error: ApiError;
  title?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <Alert tone="danger" title={title ?? errorMessage(error, t)} action={action} className={className}>
      {title ? <p>{errorMessage(error, t)}</p> : null}
      {error.requestId ? (
        <p className="mt-1 text-2xs text-fg-subtle tabular">{t("common.requestId", { id: error.requestId })}</p>
      ) : null}
    </Alert>
  );
}
