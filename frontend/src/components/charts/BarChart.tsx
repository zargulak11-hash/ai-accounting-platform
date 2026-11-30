import { clsx } from "clsx";

/**
 * Grouped bar chart from the reference ("Даромад ва харҷ"):
 * per group a primary bar (mint gradient, gold when highlighted) and a muted secondary bar,
 * 27 px bars, 7 px apart, 8 px radius, no axes or grid lines; highlighted label gold + bold.
 *
 * Not used by Module 01 screens (no financial data exists yet); kept for later modules and the
 * dev-only design preview. Unused components are tree-shaken from the production bundle.
 */
export interface BarGroup {
  label: string;
  primary: number;
  secondary: number;
  highlight?: boolean;
}

export function BarChart({
  groups,
  height = 237,
  ariaLabel,
  className,
}: {
  groups: readonly BarGroup[];
  height?: number;
  ariaLabel: string;
  className?: string;
}) {
  const max = Math.max(1, ...groups.flatMap((g) => [g.primary, g.secondary]));
  const pct = (value: number) => `${Math.max(0, (value / max) * 100).toFixed(2)}%`;

  return (
    // Narrow screens: the chart keeps its bar geometry and scrolls inside its card instead of overflowing the page.
    <figure className={clsx("w-full overflow-x-auto", className)} aria-label={ariaLabel} role="img">
      <div className="min-w-[380px]">
      <div className="flex items-end justify-between gap-2" style={{ height }}>
        {groups.map((group) => (
          <div key={group.label} className="flex h-full items-end gap-[7px]">
            <div
              className={clsx(
                "w-[27px] rounded-[8px] bg-linear-to-b",
                group.highlight ? "from-gold-300 to-gold-600" : "from-brand-300 to-brand-700",
              )}
              style={{ height: pct(group.primary) }}
            />
            <div className="w-[27px] rounded-[8px] bg-chart-muted" style={{ height: pct(group.secondary) }} />
          </div>
        ))}
      </div>
      <div className="mt-[10px] flex justify-between gap-2" aria-hidden>
        {groups.map((group) => (
          <span
            key={group.label}
            className={clsx(
              "w-[61px] text-center text-[12px]",
              group.highlight ? "font-extrabold text-gold-400" : "font-medium text-fg-subtle",
            )}
          >
            {group.label}
          </span>
        ))}
      </div>
      </div>
    </figure>
  );
}

export function ChartLegend({ items }: { items: readonly { label: string; tone: "brand" | "muted" }[] }) {
  return (
    <ul className="flex items-center gap-4 text-[12px] font-medium text-fg-muted">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            className={clsx("size-2.5 rounded-full", item.tone === "brand" ? "bg-brand-400" : "bg-chart-legend-muted")}
            aria-hidden
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
