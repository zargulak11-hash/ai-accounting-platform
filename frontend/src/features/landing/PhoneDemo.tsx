import {
  ArrowLeft,
  Bell,
  Box,
  ChartColumn,
  House,
  Lightbulb,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Receipt,
  Search,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

import symbolUrl from "@/assets/brand/finlediq-symbol.webp";

import { useLandingText, type LandingTranslate } from "./landing-i18n";
import type { LandingKey } from "./messages/en";

/**
 * Silent, looping product demonstration inside the hero phone — an animated UI (pure CSS keyframes), not a
 * video: no media file, no audio, no controls, no extra download.
 *
 * One 24 s timeline (`--demo-cycle` in landing.css). Six screens, 4 s each; the loop's wrap-around is the
 * seventh step (Reports → back to the Dashboard):
 *   0 s Dashboard · 4 s Products · 8 s Product details · 12 s Sale · 16 s Expenses · 20 s Reports
 * Every screen, its staggered content, the tap indicators and the tab bar run on that same cycle, offset by
 * `--at` (seconds), so everything stays in step forever without JavaScript timers.
 *
 * Honesty: products, categories, prices, units and barcodes exist in FINLEDIQ today. Stock, sales, expenses and
 * reports are in development — those screens carry the "In development" badge and show no "success" message.
 * All data is fictional sample data.
 *
 * With reduced motion only the static dashboard is shown. Off-screen, the whole demo pauses (and resumes in step).
 */

function at(seconds: number): CSSProperties {
  return { "--at": `${seconds}s` } as CSSProperties;
}

/** A content block that rises in shortly after its screen appears. */
function Rise({ at: seconds, className, children }: { at: number; className?: string; children: ReactNode }) {
  return (
    <div className={`lp-demo-rise ${className ?? ""}`} style={at(seconds)}>
      {children}
    </div>
  );
}

/** Simulated finger tap: a soft ring that appears and expands at `seconds`. */
function Tap({ at: seconds, className }: { at: number; className?: string }) {
  return <span className={`lp-demo-tap ${className ?? ""}`} style={at(seconds)} />;
}

function Screen({ index, children }: { index: number; children: ReactNode }) {
  return (
    <section className={`lp-demo-screen lp-demo-screen--${index}`} style={at(index * 4)}>
      {children}
    </section>
  );
}

function ConceptBadge({ lt }: { lt: LandingTranslate }) {
  return <span className="lp-demo-badge">{lt("status.inDevelopment")}</span>;
}

function ScreenTitle({ lt, title, concept }: { lt: LandingTranslate; title: string; concept?: boolean }) {
  return (
    <div className="lp-demo-title">
      <b>{title}</b>
      {concept ? <ConceptBadge lt={lt} /> : null}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ screens

function DashboardScreen({ lt }: { lt: LandingTranslate }) {
  return (
    <Screen index={0}>
      <Rise at={0.1} className="lp-app-header">
        <span className="lp-app-avatar">{lt("mock.initial")}</span>
        <span className="lp-app-hello">
          <small>{lt("mock.welcome")}</small>
          <b>{lt("mock.name")}</b>
        </span>
        <span className="lp-app-bell">
          <Bell />
          <i />
        </span>
      </Rise>
      <Rise at={0.2} className="lp-app-business">
        <img className="lp-app-business-logo" src={symbolUrl} alt="" aria-hidden draggable={false} />
        <span>{lt("mock.business")}</span>
        <span className="lp-app-period">{lt("mock.period")}</span>
      </Rise>
      <Rise at={0.32} className="lp-app-balance">
        <small>{lt("mock.profit")}</small>
        <b>
          92 300 <em>{lt("mock.currency")}</em>
        </b>
        <span className="lp-app-chip">↑ 18,7%</span>
        <svg viewBox="0 0 120 36" className="lp-app-spark" preserveAspectRatio="none" aria-hidden>
          <path d="M0 30 C 14 28, 20 18, 34 21 S 56 30, 68 18 S 92 6, 104 10 S 116 4, 120 2" />
        </svg>
      </Rise>
      <Rise at={0.44} className="lp-app-stats">
        <div className="lp-app-stat">
          <small>{lt("mock.income")}</small>
          <b>128 500</b>
          <span className="is-up">↑ 12,4%</span>
        </div>
        <div className="lp-app-stat">
          <small>{lt("mock.expenses")}</small>
          <b>36 200</b>
          <span className="is-down">↓ 4,8%</span>
        </div>
      </Rise>
      <Rise at={0.56} className="lp-app-card">
        <div className="lp-app-card-head">
          <b>{lt("mock.chart")}</b>
          <small>{lt("mock.period")}</small>
        </div>
        <svg viewBox="0 0 200 80" className="lp-app-chart lp-demo-draw" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="lp-app-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.32" />
              <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lp-app-line" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#a78bfa" />
              <stop offset="1" stopColor="#4f6bff" />
            </linearGradient>
          </defs>
          <path
            className="lp-app-chart-area"
            d="M0 64 C 18 60, 26 48, 44 52 S 70 62, 86 46 S 116 30, 132 36 S 162 24, 176 16 S 194 10, 200 8 L 200 80 L 0 80 Z"
          />
          <path
            className="lp-app-chart-line"
            d="M0 64 C 18 60, 26 48, 44 52 S 70 62, 86 46 S 116 30, 132 36 S 162 24, 176 16 S 194 10, 200 8"
          />
        </svg>
      </Rise>
      <Rise at={0.68} className="lp-app-card lp-app-products">
        <span className="lp-app-products-icon">
          <Package />
        </span>
        <span className="lp-app-products-text">
          <b>{lt("mock.products")}</b>
          <small>{lt("mock.productsMeta")}</small>
        </span>
        <b className="lp-app-products-num">1 284</b>
      </Rise>
    </Screen>
  );
}

const PRODUCTS: { name: LandingKey; price: string }[] = [
  { name: "demo.p1", price: "14.00" },
  { name: "demo.p2", price: "9.50" },
  { name: "demo.p3", price: "21.00" },
  { name: "demo.p4", price: "11.50" },
  { name: "demo.p5", price: "16.00" },
];

function ProductsScreen({ lt }: { lt: LandingTranslate }) {
  const currency = lt("mock.currency");
  return (
    <Screen index={1}>
      <Rise at={4.1}>
        <ScreenTitle lt={lt} title={lt("mock.products")} />
      </Rise>
      <Rise at={4.2} className="lp-demo-search">
        <Search />
        <span>{lt("demo.search")}</span>
      </Rise>
      <Rise at={4.28} className="lp-demo-chips">
        <span className="is-active">{lt("demo.cat.all")}</span>
        <span>{lt("demo.cat.groceries")}</span>
        <span>{lt("demo.cat.drinks")}</span>
      </Rise>
      <div className="lp-demo-scrollbox">
        <div className="lp-demo-scroll">
          {PRODUCTS.map(({ name, price }, index) => (
            <Rise key={name} at={4.36 + index * 0.08} className="lp-demo-row">
              <span className="lp-demo-row-icon">
                <Box />
              </span>
              <span className="lp-demo-row-text">
                <b>{lt(name)}</b>
                <small>{lt("demo.cat.groceries")}</small>
              </span>
              <b className="lp-demo-row-price">
                {price} <em>{currency}</em>
              </b>
              {index === 0 ? <Tap at={7.3} /> : null}
            </Rise>
          ))}
        </div>
      </div>
    </Screen>
  );
}

function DetailRow({ label, value, concept, lt }: { label: string; value: string; concept?: boolean; lt: LandingTranslate }) {
  return (
    <div className="lp-demo-kv">
      <small>{label}</small>
      <b>{value}</b>
      {concept ? <ConceptBadge lt={lt} /> : null}
    </div>
  );
}

function ProductDetailScreen({ lt }: { lt: LandingTranslate }) {
  return (
    <Screen index={2}>
      <Rise at={8.1} className="lp-demo-back">
        <ArrowLeft />
        <b>{lt("demo.product")}</b>
      </Rise>
      <Rise at={8.2} className="lp-demo-hero-tile">
        <Package />
      </Rise>
      <Rise at={8.3} className="lp-demo-product-head">
        <b>{lt("demo.p1")}</b>
        <span className="lp-demo-pill">{lt("demo.cat.groceries")}</span>
      </Rise>
      <Rise at={8.4} className="lp-demo-price">
        <small>{lt("demo.price")}</small>
        <b>
          14.00 <em>{lt("mock.currency")}</em>
        </b>
      </Rise>
      <Rise at={8.5} className="lp-app-card lp-demo-kvs">
        <DetailRow lt={lt} label={lt("demo.unit")} value={lt("demo.unitKg")} />
        <DetailRow lt={lt} label={lt("demo.barcode")} value="4 870 001 234 567" />
        <DetailRow lt={lt} label={lt("demo.category")} value={lt("demo.cat.groceries")} />
        <DetailRow lt={lt} label={lt("demo.stock")} value={`48 ${lt("demo.unitKg")}`} concept />
      </Rise>
    </Screen>
  );
}

const SALE_ITEMS: { name: LandingKey; qty: string; sum: string }[] = [
  { name: "demo.p1", qty: "2 × 14.00", sum: "28.00" },
  { name: "demo.p3", qty: "1 × 21.00", sum: "21.00" },
  { name: "demo.p2", qty: "4 × 9.50", sum: "38.00" },
];

function SaleScreen({ lt }: { lt: LandingTranslate }) {
  const currency = lt("mock.currency");
  return (
    <Screen index={3}>
      <Rise at={12.1}>
        <ScreenTitle lt={lt} title={lt("demo.newSale")} concept />
      </Rise>
      <Rise at={12.2} className="lp-demo-subtle">
        {lt("demo.items")}
      </Rise>
      {SALE_ITEMS.map(({ name, qty, sum }, index) => (
        <Rise key={name} at={12.45 + index * 0.45} className="lp-demo-row lp-demo-sale-row">
          <span className="lp-demo-row-text">
            <b>{lt(name)}</b>
            <small>{qty}</small>
          </span>
          <span className="lp-demo-qty">
            <Minus />
            <Plus />
          </span>
          <b className="lp-demo-row-price">{sum}</b>
        </Rise>
      ))}
      <Rise at={13.8} className="lp-demo-total">
        <span>{lt("demo.total")}</span>
        <b>
          87.00 <em>{currency}</em>
        </b>
      </Rise>
      <Rise at={14} className="lp-demo-cta">
        {lt("demo.checkout")}
        <Tap at={14.6} />
      </Rise>
      <div className="lp-demo-receipt" style={at(14.9)}>
        <Receipt />
        <span>
          <small>{lt("demo.receipt")}</small>
          <b>
            87.00 {currency} · {lt("demo.items")}
          </b>
        </span>
      </div>
    </Screen>
  );
}

const EXPENSES: { label: LandingKey; amount: string; icon: LucideIcon; tone: string }[] = [
  { label: "demo.e1", amount: "2 500", icon: House, tone: "violet" },
  { label: "demo.e2", amount: "640", icon: Lightbulb, tone: "amber" },
  { label: "demo.e3", amount: "380", icon: Truck, tone: "blue" },
];

function ExpensesScreen({ lt }: { lt: LandingTranslate }) {
  const currency = lt("mock.currency");
  return (
    <Screen index={4}>
      <Rise at={16.1}>
        <ScreenTitle lt={lt} title={lt("mock.expenses")} concept />
      </Rise>
      <Rise at={16.2} className="lp-demo-sum-card">
        <small>{lt("mock.period")}</small>
        <b>
          3 640 <em>{currency}</em>
        </b>
        <span className="lp-demo-meter">
          <i />
        </span>
      </Rise>
      <div className="lp-demo-new-expense" style={at(17.4)}>
        <span className="lp-demo-row-icon tone-pink">
          <PackagePlus />
        </span>
        <span className="lp-demo-row-text">
          <b>{lt("demo.e4")}</b>
          <small>{lt("mock.period")}</small>
        </span>
        <b className="lp-demo-row-price">−120</b>
      </div>
      {EXPENSES.map(({ label, amount, icon: Icon, tone }, index) => (
        <Rise key={label} at={16.35 + index * 0.1} className="lp-demo-row">
          <span className={`lp-demo-row-icon tone-${tone}`}>
            <Icon />
          </span>
          <span className="lp-demo-row-text">
            <b>{lt(label)}</b>
            <small>{lt("mock.period")}</small>
          </span>
          <b className="lp-demo-row-price">−{amount}</b>
        </Rise>
      ))}
    </Screen>
  );
}

const REPORT_BARS = [
  [46, 28],
  [58, 34],
  [52, 30],
  [70, 38],
  [64, 36],
  [82, 40],
  [96, 44],
] as const;

function ReportsScreen({ lt }: { lt: LandingTranslate }) {
  const currency = lt("mock.currency");
  return (
    <Screen index={5}>
      <Rise at={20.1}>
        <ScreenTitle lt={lt} title={lt("mock.tab.reports")} concept />
      </Rise>
      <Rise at={20.2} className="lp-demo-segment">
        <span>{lt("demo.week")}</span>
        <span className="is-active">{lt("mock.period")}</span>
      </Rise>
      <Rise at={20.3} className="lp-app-card lp-demo-report">
        <div className="lp-app-card-head">
          <b>{lt("mock.chart")}</b>
          <small>{lt("mock.period")}</small>
        </div>
        <div className="lp-demo-bars">
          {REPORT_BARS.map(([income, expense], index) => (
            <div key={index} className="lp-demo-bar-pair">
              <span
                className={`lp-demo-bar${index === REPORT_BARS.length - 1 ? " is-hot" : ""}`}
                style={{ height: `${income}%`, ...at(20.45 + index * 0.09) }}
              />
              <span className="lp-demo-bar is-muted" style={{ height: `${expense}%`, ...at(20.5 + index * 0.09) }} />
            </div>
          ))}
        </div>
        <div className="lp-demo-legend">
          <span className="is-income">{lt("mock.income")}</span>
          <span className="is-expense">{lt("mock.expenses")}</span>
        </div>
      </Rise>
      <Rise at={21.3} className="lp-demo-profit">
        <span className="lp-demo-row-icon tone-green">
          <Wallet />
        </span>
        <span className="lp-demo-row-text">
          <b>{lt("demo.netProfit")}</b>
          <small>{lt("mock.period")}</small>
        </span>
        <b className="lp-demo-row-price is-up">
          +42 250 <em>{currency}</em>
        </b>
      </Rise>
    </Screen>
  );
}

// ------------------------------------------------------------------------------------------------ tab bar

const TABS: { key: string; label: LandingKey | null; icon: LucideIcon }[] = [
  { key: "home", label: "mock.tab.home", icon: House },
  { key: "products", label: "mock.tab.products", icon: Package },
  { key: "sale", label: null, icon: Plus },
  { key: "expenses", label: "mock.tab.expenses", icon: Wallet },
  { key: "reports", label: "mock.tab.reports", icon: ChartColumn },
];

/** Tab taps, in order: Products (→ list), + (→ sale), Expenses, Reports, Home (loop back to the dashboard). */
const TAB_TAPS: { tab: string; at: number }[] = [
  { tab: "products", at: 3.3 },
  { tab: "sale", at: 11.3 },
  { tab: "expenses", at: 15.5 },
  { tab: "reports", at: 19.3 },
  { tab: "home", at: 23.3 },
];

export function PhoneDemo() {
  const { lt } = useLandingText();
  const ref = useRef<HTMLDivElement>(null);

  // Pause the whole demo while the phone is off-screen; everything resumes in step (one shared timeline).
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    // With reduced motion nothing animates (a still dashboard), so there is nothing to pause.
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      element.classList.toggle("is-paused", entry ? !entry.isIntersecting : false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="lp-app lp-demo">
      <div className="lp-app-status">
        <span>{lt("mock.time")}</span>
        <span className="lp-app-island" />
        <span className="lp-app-status-icons">
          <i className="lp-app-signal" />
          <i className="lp-app-battery" />
        </span>
      </div>

      <div className="lp-demo-stage">
        <DashboardScreen lt={lt} />
        <ProductsScreen lt={lt} />
        <ProductDetailScreen lt={lt} />
        <SaleScreen lt={lt} />
        <ExpensesScreen lt={lt} />
        <ReportsScreen lt={lt} />
      </div>

      <nav className="lp-app-tabs lp-demo-tabs">
        {TABS.map(({ key, label, icon: Icon }) =>
          label ? (
            <span key={key} className={`lp-demo-tab lp-demo-tab--${key}`}>
              <Icon />
              {lt(label)}
            </span>
          ) : (
            <span key={key} className="lp-app-fab lp-demo-tab--sale">
              <Icon />
            </span>
          ),
        )}
        {TAB_TAPS.map(({ tab, at: seconds }) => (
          <Tap key={tab} at={seconds} className={`lp-demo-tap--tab lp-demo-tap--${tab}`} />
        ))}
      </nav>
    </div>
  );
}
