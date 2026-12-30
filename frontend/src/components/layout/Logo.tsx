import { clsx } from "clsx";

import symbolUrl from "@/assets/brand/finlediq-symbol.webp";

/**
 * The FINLEDIQ symbol from the approved logo artwork (src/assets/brand/finlediq-symbol.webp: the violet → blue
 * "F" with the rising chart and arrow, cut out of finlediq-logo.webp with its colours unchanged).
 * Height 35 px by default (the old tile size), artwork proportions 357 × 272.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src={symbolUrl}
      alt=""
      aria-hidden
      draggable={false}
      className={clsx("block h-[35px] w-auto shrink-0 select-none [aspect-ratio:357/272]", className)}
    />
  );
}

/**
 * FINLEDIQ logo: the artwork's symbol and its own FINLEDIQ lettering (the `brand-wordmark` utility in
 * styles/index.css) — "FINLED" in the text colour of the active theme, "IQ" in the artwork's violet → blue.
 */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)} aria-label="FINLEDIQ" role="img">
      <LogoMark />
      {compact ? null : <span aria-hidden className="brand-wordmark block h-[16px] shrink-0" />}
    </span>
  );
}
