import type { ReactNode } from "react";

/** Read-only label/value row in the reference list-row style (#172820, 55 px, radius 14). */
export function DetailRow({ label, value, emptyText }: { label: ReactNode; value: ReactNode; emptyText: string }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="flex min-h-[55px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl bg-surface-raised px-4 py-2.5">
      <dt className="shrink-0 text-[13px] font-medium text-fg-muted">{label}</dt>
      <dd className={empty ? "text-[13px] font-medium text-fg-subtle" : "min-w-0 text-[13px] font-bold break-words text-fg"}>
        {empty ? emptyText : value}
      </dd>
    </div>
  );
}
