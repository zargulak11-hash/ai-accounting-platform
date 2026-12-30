import { useCallback, useEffect, useState, type AnimationEvent } from "react";

import logoUrl from "@/assets/brand/finlediq-logo.webp";
import { useI18n } from "@/lib/i18n/context";

import "./intro.css";

/**
 * Cinematic FINLEDIQ brand intro, shown once per browser tab session to signed-out visitors before the landing page.
 *
 * The logo is the supplied FINLEDIQ artwork (src/assets/brand/finlediq-logo.webp, a WebP of the original image),
 * shown as two crops of the same file: the F symbol with its rising chart/arrow, and the FINLEDIQ wordmark. Their
 * navy backdrop blends into the intro scene (intro.css). Replace that one file to update the logo.
 *
 * Pure CSS timeline (intro.css); JavaScript only decides whether to show it, starts the logo phases once the image
 * has loaded, and removes the overlay when its exit fade ends. The landing page is already rendered underneath, so
 * the hand-over has no layout jump. While it plays, `data-lp-intro` on <html> holds the landing page's entrance
 * animations at their first frame, so the hero animates in as the intro fades. It never touches `data-theme`.
 *
 * Safety nets: skipped with reduced motion or once seen in this tab; if the logo fails or takes longer than
 * LOAD_TIMEOUT_MS the intro steps aside at once; a timer removes it even if CSS animations never run.
 * Skip: the Skip button (keyboard reachable — first in tab order), Escape, or a click anywhere.
 */

const INTRO_SEEN_KEY = "finlediq.introSeen";
const INTRO_ATTRIBUTE = "data-lp-intro";
/** theme-init.js paints the first frame of "/" in the intro navy (value "intro") or lavender (""). */
const FIRST_PAINT_ATTRIBUTE = "data-public-home";
/** The logo must be ready within this time, or the visitor goes straight to the landing page. */
const LOAD_TIMEOUT_MS = 2000;
/** Safety net after the logo is ready: a little longer than the CSS timeline (3.5 s). */
const PLAY_MAX_MS = 4300;

const SKIP_LABEL = { en: "Skip intro", ru: "Пропустить", tg: "Гузаронидан" } as const;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function alreadySeen(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Storage blocked: the intro may simply play again on the next full page load.
  }
}

/** From now on the page behind the website is lavender again (overscroll, the moment after the fade). */
function releaseFirstPaint() {
  const root = document.documentElement;
  if (root.hasAttribute(FIRST_PAINT_ATTRIBUTE)) root.setAttribute(FIRST_PAINT_ATTRIBUTE, "");
}

type Phase = "loading" | "playing" | "skipping";

export function BrandIntro() {
  const { language } = useI18n();
  const [visible, setVisible] = useState(() => !alreadySeen() && !prefersReducedMotion());
  const [phase, setPhase] = useState<Phase>("loading");

  const finish = useCallback(() => setVisible(false), []);
  const skip = useCallback(() => setPhase("skipping"), []);

  useEffect(() => {
    if (!visible) {
      releaseFirstPaint();
      return;
    }
    markSeen();
    const root = document.documentElement;
    root.setAttribute(INTRO_ATTRIBUTE, "");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") skip();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.removeAttribute(INTRO_ATTRIBUTE);
    };
  }, [visible, skip]);

  // Logo not ready in time: go straight to the website. Ready: cap the play time.
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(finish, phase === "loading" ? LOAD_TIMEOUT_MS : PLAY_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [visible, phase, finish]);

  if (!visible) return null;

  // Only the overlay's own animation is its exit fade (children's animations bubble but have another target).
  const onAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) finish();
  };
  const onLogoLoad = () => setPhase((current) => (current === "loading" ? "playing" : current));

  return (
    <div
      className={`fi-intro is-${phase}`}
      data-testid="brand-intro"
      onAnimationEnd={onAnimationEnd}
      onClick={skip}
    >
      <div className="fi-scene" aria-hidden>
        <span className="fi-ambient" />
        <span className="fi-arc fi-arc--violet" />
        <span className="fi-arc fi-arc--blue" />
        <span className="fi-arc fi-arc--faint" />
        <span className="fi-glow" />
      </div>
      {/* Keys out the artwork's dark-blue backdrop behind the wordmark: blue channel 0–75 % → 0 (the backdrop is at
          most ~72 %), 85–100 % unchanged, so the white / cyan / purple letters keep their exact colours. */}
      <svg className="fi-defs" aria-hidden focusable="false">
        <filter id="fi-name-key" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncB type="table" tableValues="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.4 0.85 0.9 0.95 1" />
          </feComponentTransfer>
        </filter>
      </svg>
      <div className="fi-content" aria-hidden>
        <span className="fi-symbol">
          <img
            className="fi-crop fi-crop--symbol"
            src={logoUrl}
            alt=""
            draggable={false}
            onLoad={onLogoLoad}
            onError={finish}
          />
        </span>
        <span className="fi-name">
          <span className="fi-name-glow" />
          <span className="fi-name-window">
            <img className="fi-crop fi-crop--name" src={logoUrl} alt="" draggable={false} />
          </span>
        </span>
      </div>
      <button
        type="button"
        className="fi-skip"
        onClick={(event) => {
          event.stopPropagation();
          skip();
        }}
      >
        {SKIP_LABEL[language]}
      </button>
    </div>
  );
}
