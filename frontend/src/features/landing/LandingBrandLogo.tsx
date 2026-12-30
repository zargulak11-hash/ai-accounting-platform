import { clsx } from "clsx";

import symbolUrl from "@/assets/brand/finlediq-symbol.webp";

/**
 * The FINLEDIQ brand mark for the website navbar, from the official logo artwork (src/assets/brand/finlediq-logo.webp):
 *
 * - Symbol: the stylized F with the rising chart and arrow (finlediq-symbol.webp), cut out of the artwork with a
 *   transparent background, colours unchanged.
 * - Wordmark: the artwork's own FINLEDIQ lettering (finlediq-wordmark-mask.webp is its letter shapes as an alpha
 *   mask), filled in landing.css with a dark navy → violet → blue treatment so it reads on the white navbar.
 *
 * Both are derived files: re-export them if the master artwork changes.
 */
export function LandingBrandLogo({ className }: { className?: string }) {
  return (
    <span className={clsx("lp-brand", className)} aria-label="FINLEDIQ" role="img">
      <img className="lp-brand-symbol" src={symbolUrl} alt="" aria-hidden draggable={false} />
      <span className="lp-brand-wordmark" aria-hidden />
    </span>
  );
}
