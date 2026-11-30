import { clsx } from "clsx";
import type { ReactNode } from "react";

/**
 * Reference "document" card (right side of the hero): near-black #0b140f, tilted −2°, receipt-style lines,
 * hairline separators and two actions (cream button + mint text button).
 * Uses Inter with tabular figures (not a system monospace font) so Tajik letters never fall back.
 */
export function DocumentCard({
  heading,
  corner,
  lines,
  actions,
  tilted = true,
  className,
}: {
  heading: ReactNode;
  corner?: ReactNode;
  lines: readonly { label: ReactNode; value: ReactNode; tone?: "default" | "brand" | "danger" | "muted" }[];
  actions?: ReactNode;
  tilted?: boolean;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-[7px] bg-document px-5 pt-4 pb-4 font-sans tabular shadow-document",
        tilted && "lg:-rotate-2",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.06em] text-fg-subtle uppercase">
        <span className="truncate">{heading}</span>
        {corner ? <span className="shrink-0 tabular">{corner}</span> : null}
      </div>
      <dl className="mt-3 space-y-[7px] border-y border-white/[0.07] py-3 text-[12px]">
        {lines.map((line, index) => (
          <div key={index} className="flex items-baseline justify-between gap-4">
            <dt className="min-w-0 truncate text-fg-subtle">{line.label}</dt>
            <dd
              className={clsx(
                "shrink-0 truncate tabular",
                {
                  default: "text-fg-nav",
                  brand: "text-success",
                  danger: "text-danger-strong",
                  muted: "text-fg-subtle/70",
                }[line.tone ?? "default"],
              )}
            >
              {line.value}
            </dd>
          </div>
        ))}
      </dl>
      {actions ? <div className="mt-3 flex items-center justify-between gap-3 font-sans">{actions}</div> : null}
    </div>
  );
}
