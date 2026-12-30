import { clsx } from "clsx";
import type { ReactNode } from "react";

import { Card } from "./Card";

/**
 * Reference KPI card ("Даромади моҳ / 102 400 смн / ↑ 6,2% …"): 130 px high, 24 px padding,
 * 13 px muted label, 25 px bold value (+ small muted unit), 12 px coloured note.
 */
export function StatCard({
  label,
  value,
  unit,
  valueTone = "default",
  note,
  noteTone = "brand",
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  valueTone?: "default" | "gold";
  note?: ReactNode;
  noteTone?: "brand" | "gold" | "danger" | "muted";
  className?: string;
}) {
  return (
    <Card className={clsx("min-h-[130px] px-6 pt-6 pb-5", className)}>
      <p className="truncate text-[13px] leading-5 font-medium text-fg-muted">{label}</p>
      <p className="mt-2 flex min-w-0 items-baseline gap-1.5">
        <span
          className={clsx(
            "truncate text-[25px] leading-8 font-extrabold tracking-[-0.02em] tabular",
            valueTone === "gold" ? "text-gold-400" : "text-fg",
          )}
          title={typeof value === "string" ? value : undefined}
        >
          {value}
        </span>
        {unit ? <span className="shrink-0 text-[12px] font-medium text-fg-muted">{unit}</span> : null}
      </p>
      {note ? (
        <p
          className={clsx(
            "mt-2 truncate text-[12px] leading-4 font-bold",
            { brand: "text-brand-text", gold: "text-gold-400", danger: "text-danger", muted: "text-fg-subtle" }[noteTone],
          )}
        >
          {note}
        </p>
      ) : null}
    </Card>
  );
}
