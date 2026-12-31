import {
  ArrowRight,
  Box,
  ChartColumn,
  ChevronDown,
  Coins,
  Package,
  ShoppingCart,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";

import { useLandingText } from "./landing-i18n";
import { SECTION_IDS, scrollToSection } from "./landing-nav";
import type { LandingKey } from "./messages/en";
import { PhoneMockup } from "./PhoneMockup";

/**
 * The six glass cards, in screen order (left column top→bottom, then right column top→bottom).
 * Each one's position, float rhythm, approach direction and turn in the approach sequence live in landing.css
 * (`.lp-slot--1` … `--6`).
 */
const CARDS: { label: LandingKey; icon: LucideIcon }[] = [
  { label: "card.sales", icon: ShoppingCart },
  { label: "card.inventory", icon: Package },
  { label: "card.expenses", icon: Coins },
  { label: "card.reports", icon: ChartColumn },
  { label: "card.employees", icon: Users },
  { label: "card.products", icon: Box },
];

/** Shared gradient for the cards' line icons (user-space units, so straight strokes render too). */
function IconGradientDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        <linearGradient id="lp-icon-stroke" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="22" y2="22">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="0.55" stopColor="#6d4aff" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Soft glowing light ribbons sweeping behind the cards and phone (static decoration). */
function HeroRibbons() {
  return (
    <svg className="lp-ribbons" viewBox="0 0 1200 640" preserveAspectRatio="none" aria-hidden focusable="false">
      <defs>
        <linearGradient id="lp-ribbon-a" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#c4b5fd" stopOpacity="0" />
          <stop offset="0.35" stopColor="#a78bfa" stopOpacity="0.7" />
          <stop offset="0.65" stopColor="#93c5fd" stopOpacity="0.7" />
          <stop offset="1" stopColor="#93c5fd" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="lp-ribbon-b" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#f9a8d4" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#bfdbfe" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="lp-ribbon-glow">
        <path d="M-40 250 C 200 120, 420 420, 600 380 S 960 160, 1240 260" stroke="url(#lp-ribbon-a)" />
        <path d="M-40 470 C 220 360, 400 600, 620 540 S 980 380, 1240 470" stroke="url(#lp-ribbon-b)" />
      </g>
      <g className="lp-ribbon-line">
        <path d="M-40 250 C 200 120, 420 420, 600 380 S 960 160, 1240 260" stroke="url(#lp-ribbon-a)" />
        <path d="M-40 470 C 220 360, 400 600, 620 540 S 980 380, 1240 470" stroke="url(#lp-ribbon-b)" />
        <path d="M80 110 C 300 40, 420 200, 600 170 S 900 40, 1120 120" stroke="url(#lp-ribbon-a)" />
      </g>
    </svg>
  );
}

/** Soft lavender waves along the bottom of the hero (static). */
function HeroWaves() {
  return (
    <svg className="lp-waves" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden focusable="false">
      <defs>
        <linearGradient id="lp-wave-a" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#e9e2ff" />
          <stop offset="1" stopColor="#dbe7ff" />
        </linearGradient>
      </defs>
      <path
        d="M0 90 C 240 20, 460 150, 720 100 S 1200 30, 1440 80 L 1440 160 L 0 160 Z"
        fill="url(#lp-wave-a)"
        opacity="0.7"
      />
      <path d="M0 120 C 300 70, 520 170, 820 120 S 1260 80, 1440 110 L 1440 160 L 0 160 Z" fill="#f4f2fe" />
    </svg>
  );
}

export function HeroSection() {
  const { lt } = useLandingText();
  return (
    <section id="top" tabIndex={-1} className="lp-hero" aria-labelledby="lp-hero-title">
      <IconGradientDefs />
      <div className="relative z-[3] mx-auto max-w-[900px] px-5 text-center sm:px-8">
        <p className="lp-eyebrow lp-eyebrow-hero lp-enter lp-enter--1">
          <Sparkles className="size-4 text-[#f59e0b]" aria-hidden />
          {lt("hero.eyebrow")}
        </p>
        <h1 id="lp-hero-title" className="lp-hero-title lp-enter lp-enter--2">
          {/* Gradient on the inner block, entry animation on the <h1>: see .lp-hero-title-text (iOS Safari). */}
          <span className="lp-hero-title-text">{lt("hero.title")}</span>
        </h1>
        <p className="lp-enter lp-enter--3 mx-auto mt-5 max-w-[620px] text-[16px] leading-[1.65] text-[#4a5278] sm:text-[18px]">
          {lt("hero.description")}
        </p>
        <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <a
            href={`#${SECTION_IDS.download}`}
            className="lp-btn lp-btn-primary lp-btn-lg lp-btn-arrow lp-enter lp-enter--4"
            onClick={(event) => scrollToSection(event, SECTION_IDS.download)}
          >
            {lt("hero.primary")}
            <ArrowRight className="size-4" aria-hidden />
          </a>
          <a
            href={`#${SECTION_IDS.features}`}
            className="lp-btn lp-btn-glass lp-btn-lg lp-enter lp-enter--5"
            onClick={(event) => scrollToSection(event, SECTION_IDS.features)}
          >
            {lt("hero.secondary")}
          </a>
        </div>
      </div>

      <div className="lp-stage">
        <div className="lp-glow" aria-hidden />
        <span className="lp-sparkle lp-sparkle--1" aria-hidden />
        <span className="lp-sparkle lp-sparkle--2" aria-hidden />
        <span className="lp-sparkle lp-sparkle--3" aria-hidden />
        <span className="lp-sparkle lp-sparkle--4" aria-hidden />
        <HeroRibbons />
        <PhoneMockup />
        <ul className="lp-cards" aria-label={lt("hero.cardsLabel")}>
          {CARDS.map(({ label, icon: Icon }, index) => (
            <li key={label} className={`lp-slot lp-slot--${index + 1}`}>
              {/* Light trail toward the phone, shown while this card makes its approach. */}
              <span className="lp-trail" aria-hidden />
              <div className="lp-approach">
                <div className="lp-float">
                  <span className="lp-card-shadow" aria-hidden />
                  <div className="lp-card">
                    {/* Glass layers (styling only): inner face, specular glints, hover light sweep. */}
                    <span className="lp-glass-inner" aria-hidden />
                    <span className="lp-glass-spec" aria-hidden />
                    <span className="lp-glass-sweep" aria-hidden />
                    <Icon className="lp-card-icon" strokeWidth={1.7} aria-hidden />
                    <span className="lp-card-label">{lt(label)}</span>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <a
        href={`#${SECTION_IDS.features}`}
        className="lp-scroll-cue"
        aria-label={lt("hero.scroll")}
        onClick={(event) => scrollToSection(event, SECTION_IDS.features)}
      >
        <ChevronDown className="size-5" aria-hidden />
      </a>
      <HeroWaves />
    </section>
  );
}
