import type { MouseEvent } from "react";

import type { LandingKey } from "./messages/en";

export const SECTION_IDS = {
  features: "features",
  solutions: "solutions",
  pricing: "pricing",
  about: "about",
  support: "support",
  howItWorks: "how-it-works",
  /** Android download section: where "Get started" leads (and every switched-off web-app address). */
  download: "download",
  /** "Sign in in the app" card inside the download section (Android); the website's "Log in" opens /login. */
  signIn: "sign-in",
} as const;

export const NAV_ITEMS: { id: string; label: LandingKey }[] = [
  { id: SECTION_IDS.features, label: "nav.features" },
  { id: SECTION_IDS.solutions, label: "nav.solutions" },
  { id: SECTION_IDS.pricing, label: "nav.pricing" },
  { id: SECTION_IDS.about, label: "nav.about" },
  { id: SECTION_IDS.support, label: "nav.support" },
  { id: SECTION_IDS.download, label: "nav.download" },
];

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * In-page link handler: smooth-scrolls to the section (instant when reduced motion is requested) and keeps the
 * URL clean. Without JavaScript the plain `#id` href still works.
 */
export function scrollToSection(event: MouseEvent<HTMLAnchorElement>, id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });
}
