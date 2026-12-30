import {
  ArrowRight,
  Boxes,
  Building2,
  ChartLine,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  Languages,
  LogIn,
  PackagePlus,
  Receipt,
  Search,
  ShoppingCart,
  Smartphone,
  Store,
  Tags,
  Truck,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";

import { CURRENT_ANDROID_RELEASE, type AndroidRelease } from "./android-release";
import { useLandingText } from "./landing-i18n";
import { SECTION_IDS, scrollToSection } from "./landing-nav";
import { LandingBrandLogo } from "./LandingBrandLogo";
import type { LandingKey } from "./messages/en";

/**
 * Scroll-reveal props: the element fades/rises in when it enters the viewport (see use-landing-motion.ts).
 * `order` staggers siblings by 70 ms. Without IntersectionObserver or with reduced motion nothing is hidden.
 */
function reveal(order = 0) {
  return { "data-reveal": "", style: { "--rd": `${order * 70}ms` } as CSSProperties };
}

/**
 * Soft background orbs and a small glass bubble behind a section. They float slowly (CSS) and drift at their own
 * speed on scroll (`data-parallax`), purely decorative.
 */
function SectionDecor({ variant }: { variant: "a" | "b" | "c" }) {
  return (
    <div className={`lp-decor lp-decor--${variant}`} aria-hidden>
      <span className="lp-orb lp-orb--1" data-parallax="0.12" />
      <span className="lp-orb lp-orb--2" data-parallax="-0.08" />
      <span className="lp-bubble" data-parallax="0.2" />
    </div>
  );
}

function SectionHeading({
  id,
  eyebrow,
  title,
  description,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mx-auto mb-12 max-w-[720px] text-center">
      <p className="lp-eyebrow" {...reveal(0)}>
        {eyebrow}
      </p>
      <h2 id={id} className="lp-h2" {...reveal(1)}>
        {title}
      </h2>
      {description ? (
        <p className="mt-4 text-[16px] leading-[1.65] text-(--fq-text-2)" {...reveal(2)}>
          {description}
        </p>
      ) : null}
    </div>
  );
}

function Section({
  id,
  labelledBy,
  className,
  decor,
  children,
}: {
  id: string;
  labelledBy: string;
  className?: string;
  decor?: "a" | "b" | "c";
  children: ReactNode;
}) {
  return (
    <section id={id} tabIndex={-1} aria-labelledby={labelledBy} className={`lp-section ${className ?? ""}`}>
      {decor ? <SectionDecor variant={decor} /> : null}
      <div className="relative mx-auto max-w-[1180px] px-5 sm:px-8">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------- features

/**
 * `available` is true only for what exists in the Android app today (Module 02 catalogue). The others are the
 * planned modules 03 (purchases & stock), 04 (sales), 06 (expenses) and 07 (daily report) of docs/mini/MODULES.md.
 */
const FEATURES: { key: string; icon: LucideIcon; available: boolean }[] = [
  { key: "products", icon: Tags, available: true },
  { key: "purchases", icon: Truck, available: false },
  { key: "sales", icon: ShoppingCart, available: false },
  { key: "inventory", icon: Boxes, available: false },
  { key: "expenses", icon: Receipt, available: false },
  { key: "reports", icon: ChartLine, available: false },
];

export function FeaturesSection() {
  const { lt } = useLandingText();
  return (
    <Section id={SECTION_IDS.features} labelledBy="lp-features-title" decor="a">
      <SectionHeading
        id="lp-features-title"
        eyebrow={lt("features.eyebrow")}
        title={lt("features.title")}
        description={lt("features.description")}
      />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ key, icon: Icon, available }, index) => (
          <li key={key} {...reveal(index % 3)}>
            <div className="lp-panel lp-interactive flex h-full flex-col p-6">
              <span className="lp-icon-tile">
                <Icon className="size-[22px]" aria-hidden />
              </span>
              <h3 className="mt-5 text-[17px] font-bold text-(--fq-ink)">
                {lt(`features.${key}.title` as LandingKey)}
              </h3>
              <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-(--fq-text-3)">
                {lt(`features.${key}.text` as LandingKey)}
              </p>
              <span className={`lp-status mt-5 ${available ? "is-live" : ""}`}>
                {lt(available ? "status.available" : "status.planned")}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- how it works

const STEPS: LucideIcon[] = [Smartphone, UserPlus, Building2, PackagePlus, ClipboardList];

export function HowItWorksSection() {
  const { lt } = useLandingText();
  return (
    <Section id={SECTION_IDS.howItWorks} labelledBy="lp-how-title" className="lp-section-tint" decor="b">
      <SectionHeading id="lp-how-title" eyebrow={lt("how.eyebrow")} title={lt("how.title")} />
      <ol className="lp-steps">
        {STEPS.map((Icon, index) => {
          const n = index + 1;
          return (
            <li key={n} {...reveal(index)}>
              <div className="lp-step lp-interactive h-full">
                <span className="lp-step-icon">
                  <Icon className="size-[22px]" aria-hidden />
                </span>
                <p className="mt-4 text-[12px] font-bold tracking-[0.08em] text-(--fq-violet) uppercase">
                  {lt("how.stepLabel", { n })}
                </p>
                <h3 className="mt-1 text-[16px] font-bold text-(--fq-ink)">{lt(`how.step${n}.title` as LandingKey)}</h3>
                <p className="mt-2 text-[14px] leading-[1.55] text-(--fq-text-3)">
                  {lt(`how.step${n}.text` as LandingKey)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- solutions

const BENEFITS: LucideIcon[] = [Tags, Search, Wallet, Store, Languages, ChartLine];

export function SolutionsSection() {
  const { lt } = useLandingText();
  return (
    <Section id={SECTION_IDS.solutions} labelledBy="lp-solutions-title" decor="c">
      <SectionHeading
        id="lp-solutions-title"
        eyebrow={lt("solutions.eyebrow")}
        title={lt("solutions.title")}
        description={lt("solutions.description")}
      />
      <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {BENEFITS.map((Icon, index) => {
          const n = index + 1;
          return (
            <li key={n} {...reveal(index % 3)}>
              <div className="lp-panel lp-interactive flex h-full gap-4 p-6">
                <span className="lp-icon-tile lp-icon-tile-soft">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="text-[16px] font-bold text-(--fq-ink)">
                    {lt(`solutions.b${n}.title` as LandingKey)}
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[1.6] text-(--fq-text-3)">
                    {lt(`solutions.b${n}.text` as LandingKey)}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- download

/** Click handler for an in-page link (smooth scroll, clean URL; the plain `#id` href works without JS). */
function toSection(id: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    scrollToSection(event, id);
  };
}

/** Installation steps for each distribution state (see android-release.ts). */
const INSTALL_STEPS: Record<AndroidRelease["status"], { title: LandingKey; steps: LandingKey[] }> = {
  unavailable: { title: "download.stepsTitle", steps: ["download.step1", "download.step2", "download.step3"] },
  apk: { title: "download.apk.stepsTitle", steps: ["download.apk.step1", "download.apk.step2", "download.apk.step3"] },
  play: {
    title: "download.play.stepsTitle",
    steps: ["download.play.step1", "download.play.step2", "download.play.step3"],
  },
};

/**
 * The official download button. Its URL comes only from android-release.ts, already validated there.
 * APK: a plain same-tab link with the download hint (the file's server sends the APK and its headers).
 * Google Play: the official listing in a new tab, announced as such to screen readers.
 */
function AndroidDownloadButton({ release }: { release: Exclude<AndroidRelease, { status: "unavailable" }> }) {
  const { lt } = useLandingText();
  if (release.status === "apk") {
    return (
      <a
        href={release.url}
        download
        type="application/vnd.android.package-archive"
        className="lp-btn lp-btn-primary lp-btn-lg"
        data-testid="android-download"
      >
        <Download className="size-4" aria-hidden />
        {lt("download.action")}
      </a>
    );
  }
  return (
    <a
      href={release.url}
      target="_blank"
      rel="noopener noreferrer"
      className="lp-btn lp-btn-primary lp-btn-lg"
      data-testid="android-download"
    >
      <ExternalLink className="size-4" aria-hidden />
      {lt("download.play.action")}
      <span className="sr-only"> {lt("download.newTab")}</span>
    </a>
  );
}

/**
 * Android download: FINLEDIQ is a mobile app, and this is where "Get started" leads. A download button is shown
 * only when android-release.ts holds a verified release (direct APK or Google Play); until then the section says
 * the release is being prepared. The "Sign in in the app" card (where "Log in" leads) explains that the website
 * has no sign-in.
 */
export function DownloadSection({ release = CURRENT_ANDROID_RELEASE }: { release?: AndroidRelease }) {
  const { lt } = useLandingText();
  const install = INSTALL_STEPS[release.status];
  return (
    <Section id={SECTION_IDS.download} labelledBy="lp-download-title" decor="a">
      <SectionHeading
        id="lp-download-title"
        eyebrow={lt("download.eyebrow")}
        title={lt("download.title")}
        description={lt("download.text")}
      />
      <div className="mx-auto grid max-w-[1040px] gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="lp-panel lp-panel-strong px-6 py-8 sm:px-10 sm:py-10" {...reveal(0)}>
          <LandingBrandLogo />
          <div className="mt-6 flex items-start gap-4">
            <span className="lp-icon-tile shrink-0">
              <Smartphone className="size-5" aria-hidden />
            </span>
            <div>
              {release.status === "unavailable" ? (
                <>
                  <p className="lp-status" data-testid="android-status">
                    {lt("download.status")}
                  </p>
                  <p className="mt-3 text-[15px] leading-[1.65] text-(--fq-text-2)">{lt("download.statusText")}</p>
                </>
              ) : (
                <>
                  <AndroidDownloadButton release={release} />
                  <p className="mt-3 text-[15px] leading-[1.65] text-(--fq-text-2)" data-testid="android-note">
                    {lt(release.status === "apk" ? "download.apk.note" : "download.play.note")}
                  </p>
                  {release.version ? (
                    <p className="mt-1 text-[14px] font-semibold text-(--fq-text-2)" data-testid="android-version">
                      {lt("download.version", { version: release.version })}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <h3 className="mt-8 text-[16px] font-bold text-(--fq-ink)">{lt(install.title)}</h3>
          <ol className="mt-3 space-y-2.5">
            {install.steps.map((key, index) => (
              <li key={key} className="flex gap-3 text-[15px] leading-[1.6] text-(--fq-text-2)">
                <span className="lp-icon-tile lp-icon-tile-soft size-7 shrink-0 text-[13px] font-bold" aria-hidden>
                  {index + 1}
                </span>
                <span>{lt(key)}</span>
              </li>
            ))}
          </ol>
        </div>
        <section
          id={SECTION_IDS.signIn}
          tabIndex={-1}
          aria-labelledby="lp-signin-title"
          className="lp-panel px-6 py-8 sm:px-10 sm:py-10"
          {...reveal(1)}
        >
          <span className="lp-icon-tile">
            <LogIn className="size-5" aria-hidden />
          </span>
          <h3 id="lp-signin-title" className="mt-5 text-[20px] font-extrabold tracking-[-0.01em] text-(--fq-ink)">
            {lt("signin.title")}
          </h3>
          <p className="mt-3 text-[15px] leading-[1.65] text-(--fq-text-2)">{lt("signin.text")}</p>
          <p className="mt-3 text-[15px] leading-[1.65] text-(--fq-text-2)">
            {lt(release.status === "unavailable" ? "signin.noApp" : "signin.noApp.ready")}
          </p>
        </section>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- pricing

/** No plans or prices are approved yet: no invented plan names, prices or trial lengths. */
export function PricingSection() {
  const { lt } = useLandingText();
  return (
    <Section id={SECTION_IDS.pricing} labelledBy="lp-pricing-title" className="lp-section-tint" decor="a">
      <div
        className="lp-panel lp-panel-strong lp-interactive mx-auto max-w-[760px] px-6 py-12 text-center sm:px-12"
        {...reveal(0)}
      >
        <p className="lp-eyebrow">{lt("pricing.eyebrow")}</p>
        <h2 id="lp-pricing-title" className="lp-h2">
          {lt("pricing.title")}
        </h2>
        <p className="mx-auto mt-4 max-w-[560px] text-[16px] leading-[1.65] text-(--fq-text-2)">{lt("pricing.text")}</p>
        <a
          href={`#${SECTION_IDS.download}`}
          className="lp-btn lp-btn-primary lp-btn-lg lp-btn-arrow mt-8"
          onClick={toSection(SECTION_IDS.download)}
        >
          {lt("pricing.cta")}
          <ArrowRight className="size-4" aria-hidden />
        </a>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- about

export function AboutSection() {
  const { lt } = useLandingText();
  const facts: { icon: LucideIcon; text: LandingKey }[] = [
    { icon: Languages, text: "about.fact1" },
    { icon: Store, text: "about.fact2" },
    { icon: Smartphone, text: "about.fact3" },
  ];
  return (
    <Section id={SECTION_IDS.about} labelledBy="lp-about-title" decor="b">
      <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="lp-eyebrow" {...reveal(0)}>
            {lt("about.eyebrow")}
          </p>
          <h2 id="lp-about-title" className="lp-h2 text-left" {...reveal(1)}>
            {lt("about.title")}
          </h2>
          <p className="mt-5 text-[16px] leading-[1.7] text-(--fq-text-2)" {...reveal(2)}>
            {lt("about.p1")}
          </p>
          <p className="mt-4 text-[16px] leading-[1.7] text-(--fq-text-2)" {...reveal(3)}>
            {lt("about.p2")}
          </p>
        </div>
        <ul className="grid gap-4">
          {facts.map(({ icon: Icon, text }, index) => (
            <li key={text} {...reveal(index + 1)}>
              <div className="lp-panel lp-interactive flex items-center gap-4 px-5 py-4">
                <span className="lp-icon-tile">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-[15px] font-semibold text-(--fq-ink)">{lt(text)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- FAQ / support

const FAQ_COUNT = 9;

/** Answer key for FAQ entry `n`. Entry 9 ("Where can I download the app?") follows the Android release state. */
function faqAnswerKey(n: number, release: AndroidRelease): LandingKey {
  if (n === 9 && release.status !== "unavailable") return "faq.a9.ready";
  return `faq.a${n}` as LandingKey;
}

export function FaqSection({ release = CURRENT_ANDROID_RELEASE }: { release?: AndroidRelease }) {
  const { lt } = useLandingText();
  return (
    <Section id={SECTION_IDS.support} labelledBy="lp-faq-title" className="lp-section-tint" decor="c">
      <SectionHeading id="lp-faq-title" eyebrow={lt("faq.eyebrow")} title={lt("faq.title")} />
      <div className="mx-auto flex max-w-[820px] flex-col gap-3">
        {Array.from({ length: FAQ_COUNT }, (_, index) => {
          const n = index + 1;
          return (
            <details key={n} className="lp-faq group" {...reveal(Math.min(index, 4))}>
              <summary className="lp-faq-q">
                <span>{lt(`faq.q${n}` as LandingKey)}</span>
                <ChevronDown className="lp-faq-chevron size-5 shrink-0" aria-hidden />
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-[1.65] text-(--fq-text-2)">{lt(faqAnswerKey(n, release))}</p>
            </details>
          );
        })}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------- closing CTA

export function ClosingCta() {
  const { lt } = useLandingText();
  return (
    <section aria-labelledby="lp-cta-title" className="px-5 pb-20 sm:px-8">
      <div className="lp-cta mx-auto max-w-[1180px]" {...reveal(0)}>
        <span className="lp-cta-orb lp-cta-orb--1" aria-hidden />
        <span className="lp-cta-orb lp-cta-orb--2" aria-hidden />
        <h2
          id="lp-cta-title"
          className="relative text-[28px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[34px]"
        >
          {lt("cta.title")}
        </h2>
        <p className="relative mt-3 text-[16px] text-white/80">{lt("cta.text")}</p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <a
            href={`#${SECTION_IDS.download}`}
            className="lp-btn lp-btn-white lp-btn-lg lp-btn-arrow"
            onClick={toSection(SECTION_IDS.download)}
          >
            {lt("nav.getStarted")}
            <ArrowRight className="size-4" aria-hidden />
          </a>
          <a
            href={`#${SECTION_IDS.signIn}`}
            className="lp-btn lp-btn-outline-light lp-btn-lg"
            onClick={toSection(SECTION_IDS.signIn)}
          >
            {lt("nav.login")}
          </a>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------- footer

function FooterLinkContent({ children }: { children: ReactNode }) {
  return (
    <>
      <ChevronRight className="lp-footer-link-icon" aria-hidden />
      <span>{children}</span>
    </>
  );
}

/** Only real destinations: no invented contacts, social links, privacy or terms pages. */
export function LandingFooter() {
  const { lt } = useLandingText();
  const sectionLinks: { id: string; label: LandingKey }[] = [
    { id: SECTION_IDS.features, label: "nav.features" },
    { id: SECTION_IDS.howItWorks, label: "footer.howItWorks" },
    { id: SECTION_IDS.about, label: "nav.about" },
    { id: SECTION_IDS.support, label: "nav.support" },
  ];
  return (
    <footer className="lp-footer">
      <span className="lp-footer-line" aria-hidden />
      <div className="relative mx-auto grid max-w-[1180px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div {...reveal(0)}>
          <a
            href="#top"
            className="lp-footer-logo inline-flex rounded-xl"
            aria-label={lt("nav.home")}
            onClick={(event) => scrollToSection(event, "top")}
          >
            <LandingBrandLogo />
          </a>
          <p className="mt-4 max-w-[320px] text-[14px] leading-[1.6] text-(--fq-text-3)">{lt("footer.tagline")}</p>
        </div>
        <nav aria-labelledby="lp-footer-product" className="lp-footer-col" {...reveal(1)}>
          <h2 id="lp-footer-product" className="lp-footer-title">
            {lt("footer.product")}
          </h2>
          <ul className="mt-4 space-y-2.5">
            {sectionLinks.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`} className="lp-footer-link" onClick={(event) => scrollToSection(event, id)}>
                  <FooterLinkContent>{lt(label)}</FooterLinkContent>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="lp-footer-account" className="lp-footer-col" {...reveal(2)}>
          <h2 id="lp-footer-account" className="lp-footer-title">
            {lt("footer.account")}
          </h2>
          <ul className="mt-4 space-y-2.5">
            <li>
              <a href={`#${SECTION_IDS.download}`} className="lp-footer-link" onClick={toSection(SECTION_IDS.download)}>
                <FooterLinkContent>{lt("footer.register")}</FooterLinkContent>
              </a>
            </li>
            <li>
              <a href={`#${SECTION_IDS.signIn}`} className="lp-footer-link" onClick={toSection(SECTION_IDS.signIn)}>
                <FooterLinkContent>{lt("nav.login")}</FooterLinkContent>
              </a>
            </li>
          </ul>
        </nav>
      </div>
      <div className="lp-footer-bottom">
        <span className="lp-footer-sep" aria-hidden />
        <p className="px-5 py-6 text-center text-[13px] text-(--fq-text-muted)">
          {lt("footer.rights", { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}
