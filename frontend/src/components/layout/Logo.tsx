import { clsx } from "clsx";

/** Reference logo tile: 35 px mint square (#5fe3b0), radius 9, dark bold "F". */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "flex size-[35px] shrink-0 items-center justify-center rounded-[9px] bg-brand-400 text-[17px] font-bold text-fg-inverse",
        className,
      )}
    >
      F
    </span>
  );
}

/** Reference wordmark: "FINLED" white + "IQ" gold, 20 px extra-bold, 12 px after the tile. */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-3", className)} aria-label="FINLEDIQ" role="img">
      <LogoMark />
      {compact ? null : (
        <span aria-hidden className="text-[20px] leading-none font-extrabold tracking-[0.02em]">
          <span className="text-fg">FINLED</span>
          <span className="ml-[13px] text-gold-400">IQ</span>
        </span>
      )}
    </span>
  );
}
