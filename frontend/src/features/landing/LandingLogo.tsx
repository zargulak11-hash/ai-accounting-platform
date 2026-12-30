import { clsx } from "clsx";

/**
 * The FINLEDIQ logo (rounded "F" tile + "FINLED IQ" wordmark, same shape as components/layout/Logo) in the
 * landing page's fixed palette. The app Logo follows the active app theme; the public website must not.
 */
export function LandingLogo({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)} aria-label="FINLEDIQ" role="img">
      <span aria-hidden className="lp-logo-mark">
        F
      </span>
      <span aria-hidden className="text-[19px] leading-none font-extrabold tracking-[0.02em]">
        <span className="text-(--fq-ink)">FINLED</span>
        <span className="ml-[0.35em] lp-text-gradient">IQ</span>
      </span>
    </span>
  );
}
