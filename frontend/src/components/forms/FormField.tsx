import { useId, type ReactNode } from "react";

import { useI18n } from "@/lib/i18n/context";
import { fieldMessage } from "@/lib/i18n/error-message";

export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  invalid: boolean;
}

/**
 * Label + control + hint + error, wired together for screen readers.
 * `error` may be a message key (client validation) or backend text (server validation).
 */
export function FormField({
  label,
  hint,
  error,
  optional = false,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  optional?: boolean;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-fg">
          {label}
        </label>
        {optional ? <span className="text-xs text-fg-subtle">{t("common.optional")}</span> : null}
      </div>
      {children({ id, "aria-describedby": describedBy, invalid: Boolean(error) })}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-fg-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-danger animate-fade-in">
          {fieldMessage(error, t)}
        </p>
      ) : null}
    </div>
  );
}
