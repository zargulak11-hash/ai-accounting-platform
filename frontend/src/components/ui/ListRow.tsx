import { clsx } from "clsx";
import type { ReactNode } from "react";

/**
 * Reference activity row ("Даромад сабт шуд"): #172820 panel, 14 px radius, 55 px high,
 * avatar · bold title + muted meta · mint value on the right.
 */
export function ListRow({
  leading,
  title,
  meta,
  trailing,
  trailingTone = "brand",
  className,
}: {
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  trailingTone?: "brand" | "gold" | "danger" | "muted";
  className?: string;
}) {
  return (
    <div className={clsx("flex min-h-[55px] items-center gap-3 rounded-2xl bg-surface-raised px-[13px] py-2.5", className)}>
      {leading}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] leading-5 font-bold text-fg">{title}</p>
        {meta ? <p className="truncate text-[11px] leading-4 font-medium text-fg-subtle">{meta}</p> : null}
      </div>
      {trailing ? (
        <div
          className={clsx(
            "shrink-0 text-[14px] font-bold tabular",
            {
              brand: "text-brand-500",
              gold: "text-gold-400",
              danger: "text-danger",
              muted: "text-fg-subtle",
            }[trailingTone],
          )}
        >
          {trailing}
        </div>
      ) : null}
    </div>
  );
}
