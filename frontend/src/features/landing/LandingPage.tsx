import "./landing.css";

import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

import { useI18n } from "@/lib/i18n/context";

import { HeroSection } from "./HeroSection";
import { useLandingText } from "./landing-i18n";
import { LandingNav } from "./LandingNav";
import {
  AboutSection,
  ClosingCta,
  DownloadSection,
  FaqSection,
  FeaturesSection,
  HowItWorksSection,
  LandingFooter,
  PricingSection,
  SolutionsSection,
} from "./LandingSections";
import { useLandingMotion } from "./use-landing-motion";

/** Browser-chrome colour of the public website (mobile address bar). */
const LANDING_THEME_COLOR = "#f3f0ff";

/**
 * Keeps the browser tab title and address-bar colour in the website's own identity while the landing page is
 * shown, and restores the app's values when leaving. It never touches `data-theme`: the four app themes are
 * unaffected, and the landing page does not follow them.
 */
function useLandingDocumentChrome(title: string) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title;
    return () => {
      document.title = previousTitle;
    };
  }, [title]);

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previousColor = meta?.content;
    if (meta) meta.content = LANDING_THEME_COLOR;
    return () => {
      if (meta && previousColor !== undefined) meta.content = previousColor;
      // Leaving "/": drop the lavender first-paint marker set by theme-init.js, so the app theme shows again.
      document.documentElement.removeAttribute("data-public-home");
    };
  }, []);
}

/**
 * Opens the section named in the address (e.g. `/#download`, where the switched-off web-app addresses lead),
 * once the landing page is on screen.
 */
function useScrollToHash() {
  const { hash } = useLocation();
  useEffect(() => {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    if (!id) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (!target) return;
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [hash]);
}

/** The public FINLEDIQ website shown at "/" to visitors who are not signed in. */
export function LandingPage() {
  const { lt } = useLandingText();
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  useLandingDocumentChrome(lt("meta.title"));
  useLandingMotion(rootRef);
  useScrollToHash();

  return (
    <div ref={rootRef} className="lp-root">
      <a href="#lp-main" className="lp-skip">
        {t("app.skipToContent")}
      </a>
      <LandingNav />
      <main id="lp-main">
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <DownloadSection />
        <SolutionsSection />
        <PricingSection />
        <AboutSection />
        <FaqSection />
        <ClosingCta />
      </main>
      <LandingFooter />
    </div>
  );
}
