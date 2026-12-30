import { useLayoutEffect, type RefObject } from "react";

/** Added to the landing root only when motion is allowed; every "hidden until revealed" style depends on it. */
const MOTION_CLASS = "lp-motion";
const REVEALED_CLASS = "is-revealed";

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Landing-page motion: scroll reveal and gentle parallax.
 *
 * - `[data-reveal]` elements fade and rise in once when they enter the viewport (IntersectionObserver; each is
 *   unobserved after revealing, so there is no ongoing cost).
 * - `[data-parallax="<speed>"]` decorations drift relative to their section while it is on screen (one passive
 *   scroll listener, at most one update per animation frame, transform-only via the CSS `translate` property).
 *
 * Nothing is hidden or moved when the visitor prefers reduced motion or IntersectionObserver is unavailable
 * (older browsers, tests): the page is then simply static. The class is set in a layout effect — before the first
 * paint — so content already in view never flashes from visible to hidden.
 */
export function useLandingMotion(rootRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion() || typeof IntersectionObserver === "undefined") return;

    root.classList.add(MOTION_CLASS);

    // ---- reveal
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add(REVEALED_CLASS);
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    root.querySelectorAll("[data-reveal]").forEach((element) => observer.observe(element));

    // ---- parallax
    const layers = Array.from(root.querySelectorAll<HTMLElement>("[data-parallax]")).map((element) => ({
      element,
      speed: Number(element.dataset.parallax) || 0,
      // Measured against the section (stable), never against the moving element itself.
      anchor: element.closest("section") ?? element.parentElement ?? element,
    }));
    let frame = 0;
    const update = () => {
      frame = 0;
      const viewportCenter = window.innerHeight / 2;
      for (const { element, speed, anchor } of layers) {
        const box = anchor.getBoundingClientRect();
        if (box.bottom < -200 || box.top > window.innerHeight + 200) continue;
        const offset = (box.top + box.height / 2 - viewportCenter) * speed;
        element.style.translate = `0 ${offset.toFixed(1)}px`;
      }
    };
    const onScroll = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame !== 0) window.cancelAnimationFrame(frame);
      root.classList.remove(MOTION_CLASS);
    };
  }, [rootRef]);
}
