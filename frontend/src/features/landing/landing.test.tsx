import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { paths } from "@/routes/paths";
import { API, BUSINESS_ID, business, me, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp, renderWebsite } from "@/test/render-app";

import { landingEn, type LandingKey } from "./messages/en";
import { landingRu } from "./messages/ru";
import { landingTg } from "./messages/tg";

const membership = {
  business_id: BUSINESS_ID,
  business_name: "Dilshod Market",
  business_status: "active" as const,
  role: "owner" as const,
  status: "active" as const,
};

const heroTitle = () => screen.findByRole("heading", { level: 1, name: landingEn["hero.title"] });

describe("public landing page", () => {
  it("is shown at / to visitors who are not signed in", async () => {
    const { router } = renderApp(paths.home);
    expect(await heroTitle()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.home);
    // All six floating glass cards are present and labelled.
    const cards = screen.getByRole("list", { name: landingEn["hero.cardsLabel"] });
    expect(within(cards).getAllByRole("listitem")).toHaveLength(6);
    for (const key of ["card.sales", "card.inventory", "card.expenses", "card.reports", "card.employees", "card.products"] as const) {
      expect(within(cards).getByText(landingEn[key])).toBeInTheDocument();
    }
    // Each card has its own animation class (own duration / delay / distance in landing.css).
    const classes = within(cards)
      .getAllByRole("listitem")
      .map((item) => item.className);
    expect(new Set(classes).size).toBe(6);
    // The hero preview is the smartphone with the light-mode app (the laptop is gone).
    expect(screen.getByRole("figure", { name: landingEn["hero.previewLabel"] })).toBeInTheDocument();
    expect(document.querySelector(".lp-phone-screen .lp-app")).not.toBeNull();
    expect(document.querySelector(".lp-laptop")).toBeNull();
    // Inside the phone: the silent looping demo (six screens on one CSS timeline; no <video>, no audio).
    expect(document.querySelectorAll(".lp-phone-screen .lp-demo .lp-demo-screen")).toHaveLength(6);
    expect(document.querySelector(".lp-phone-screen video, .lp-phone-screen audio")).toBeNull();
    expect(document.querySelector(".lp-phone-screen")?.getAttribute("aria-hidden")).toBe("true");
    // The sample user is Muhammad (Муҳаммад in Russian and Tajik); the old sample name is gone.
    expect(document.querySelector(".lp-demo-screen--0 .lp-app-hello b")?.textContent).toBe("Muhammad");
    expect(document.body.textContent).not.toMatch(/Aziza|Азиза/);
    // Every card has its own approach trail toward the phone.
    expect(within(cards).getAllByRole("listitem").every((item) => item.querySelector(".lp-trail"))).toBe(true);
    // Every main section is there.
    for (const id of ["features", "how-it-works", "download", "solutions", "pricing", "about", "support"]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("shows the official FINLEDIQ symbol and wordmark in the navbar, not the old F placeholder", async () => {
    renderApp(paths.home);
    await heroTitle();
    const nav = screen.getByRole("navigation", { name: landingEn["nav.label"] });
    const brand = within(nav).getByRole("img", { name: "FINLEDIQ" });
    expect(brand).toHaveClass("lp-brand");
    expect(brand.querySelector("img.lp-brand-symbol")?.getAttribute("src")).toMatch(/finlediq-symbol\.webp/);
    expect(brand.querySelector(".lp-brand-wordmark")).not.toBeNull();
    expect(nav.querySelector(".lp-logo-mark")).toBeNull();
    expect(brand).not.toHaveTextContent("F");
  });

  it("shows the same FINLEDIQ symbol and wordmark in the footer, not the old F placeholder", async () => {
    renderApp(paths.home);
    await heroTitle();
    const footer = screen.getByRole("contentinfo");
    const brand = within(footer).getByRole("img", { name: "FINLEDIQ" });
    expect(brand).toHaveClass("lp-brand");
    expect(brand.querySelector("img.lp-brand-symbol")?.getAttribute("src")).toMatch(/finlediq-symbol\.webp/);
    expect(brand.querySelector(".lp-brand-wordmark")).not.toBeNull();
    expect(footer.querySelector(".lp-logo-mark")).toBeNull();
  });

  it("does not change the app theme", async () => {
    const before = document.documentElement.dataset.theme;
    renderApp(paths.home);
    await heroTitle();
    expect(document.documentElement.dataset.theme).toBe(before);
  });

  describe("mobile-only website: the app is the FINLEDIQ Android application", () => {
    beforeEach(() => {
      // jsdom has no layout: scrolling is recorded, not performed.
      Element.prototype.scrollIntoView = vi.fn();
    });

    it("Get started leads to the Android download section (hero, navbar, pricing, closing block)", async () => {
      const user = userEvent.setup();
      const { router } = renderWebsite(paths.home);
      await heroTitle();
      const starts = [
        ...screen.getAllByRole("link", { name: landingEn["hero.primary"] }),
        screen.getByRole("link", { name: landingEn["pricing.cta"] }),
      ];
      expect(starts.length).toBeGreaterThanOrEqual(4);
      for (const link of starts) expect(link).toHaveAttribute("href", "#download");
      const [hero] = starts;
      if (!hero) throw new Error("missing CTA");
      await user.click(hero);
      const download = document.getElementById("download");
      expect(download).toHaveFocus();
      expect(router.state.location.pathname).toBe(paths.home);
    });

    it("Log in (navbar, mobile menu, closing block) opens the web app's sign-in page", async () => {
      const user = userEvent.setup();
      const { router } = renderWebsite(paths.home);
      await heroTitle();
      const logins = screen.getAllByRole("link", { name: landingEn["nav.login"] });
      expect(logins.length).toBeGreaterThanOrEqual(3);
      for (const link of logins) expect(link).toHaveAttribute("href", paths.login);
      // The Android "sign in in the app" card stays in the download section.
      expect(screen.getByRole("region", { name: landingEn["signin.title"] })).toHaveTextContent(
        landingEn["signin.text"],
      );
      const nav = screen.getByRole("navigation", { name: landingEn["nav.label"] });
      await user.click(within(nav).getByRole("link", { name: landingEn["nav.login"] }));
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(paths.login);
      });
      expect(await screen.findByLabelText(/password/i, { selector: "input" })).toBeInTheDocument();
    });

    it("matches the app: only the product catalogue is available, the other modules are planned", async () => {
      renderWebsite(paths.home);
      await heroTitle();
      const features = document.getElementById("features");
      if (!features) throw new Error("missing features");
      const statuses = [...features.querySelectorAll(".lp-status")].map((element) => element.textContent);
      expect(statuses).toEqual([
        landingEn["status.available"],
        ...Array.from({ length: 5 }, () => landingEn["status.planned"]),
      ]);
      expect(within(features).getByText(landingEn["features.reports.title"])).toBeInTheDocument();
      // Employee records and payroll are not part of the approved plan: nowhere outside the (frozen) hero.
      for (const id of ["features", "how-it-works", "solutions", "pricing", "about", "support", "download"]) {
        expect(document.getElementById(id)?.textContent ?? "").not.toMatch(/employee|payroll|salar/i);
      }
      expect(document.querySelectorAll("#support details")).toHaveLength(9);
      expect(within(features).queryByText(landingEn["status.inDevelopment"])).toBeNull();
    });

    it("shows the Android release as in preparation, with no download link while none is verified", async () => {
      renderWebsite(paths.home);
      await heroTitle();
      const section = screen.getByRole("region", { name: landingEn["download.title"] });
      expect(within(section).getByTestId("android-status")).toHaveTextContent(landingEn["download.status"]);
      expect(within(section).getByRole("img", { name: "FINLEDIQ" })).toBeInTheDocument();
      expect(within(section).queryByRole("link", { name: landingEn["download.action"] })).toBeNull();
      expect(document.querySelector('a[href$=".apk"], a[href*="play.google"], a[download]')).toBeNull();
      for (const key of ["download.step1", "download.step2", "download.step3"] as const) {
        expect(within(section).getByText(landingEn[key])).toBeInTheDocument();
      }
    });
  });

  it("switches language (TJ / RU / EN) and remembers the choice", async () => {
    const user = userEvent.setup();
    renderApp(paths.home);
    await heroTitle();
    const nav = screen.getByRole("navigation", { name: landingEn["nav.label"] });

    await user.click(within(nav).getByRole("button", { name: "Русский" }));
    expect(screen.getByRole("heading", { level: 1, name: landingRu["hero.title"] })).toBeInTheDocument();
    expect(window.localStorage.getItem("finlediq.language")).toBe("ru");

    const navRu = screen.getByRole("navigation", { name: landingRu["nav.label"] });
    await user.click(within(navRu).getByRole("button", { name: "Тоҷикӣ" }));
    expect(screen.getByRole("heading", { level: 1, name: landingTg["hero.title"] })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: landingTg["nav.label"] })).getByRole("button", { name: "Тоҷикӣ" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("web-app tree (switched off in the website): sends signed-in users from / to their start page", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    server.use(
      mock.get(`${API}/me`, () =>
        HttpResponse.json(me({ businesses: [membership, { ...membership, business_id: "other" }] })),
      ),
    );
    const { router } = renderApp(paths.home);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.businesses);
    });
    expect(screen.queryByRole("heading", { level: 1, name: landingEn["hero.title"] })).not.toBeInTheDocument();
  });

  it("web-app tree (switched off in the website): opens the only business directly for a signed-in owner", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ businesses: [membership] }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () => HttpResponse.json(business())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () => HttpResponse.json({ items: [], total: 0 })),
    );
    const { router } = renderApp(paths.home);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.business(BUSINESS_ID));
    });
  });
});

describe("landing translations", () => {
  const keys = Object.keys(landingEn) as LandingKey[];

  it("name the sample user Муҳаммад in Russian and Tajik", () => {
    expect(landingRu["mock.name"]).toBe("Муҳаммад");
    expect(landingTg["mock.name"]).toBe("Муҳаммад");
    expect(landingEn["mock.name"]).toBe("Muhammad");
  });

  it("are complete and non-empty in Tajik and Russian", () => {
    for (const catalog of [landingTg, landingRu]) {
      expect(Object.keys(catalog).sort()).toEqual([...keys].sort());
      for (const key of keys) expect(catalog[key].trim()).not.toBe("");
    }
  });

  it("are really translated (no English left except brand names and shared placeholders)", () => {
    const sameAllowed = new Set<LandingKey>(["mock.time", "mock.currency"]);
    for (const catalog of [landingTg, landingRu]) {
      for (const key of keys) {
        if (sameAllowed.has(key)) continue;
        expect(catalog[key], key).not.toBe(landingEn[key]);
      }
    }
  });
});

describe("landing motion", () => {
  type Callback = (entries: { isIntersecting: boolean; target: Element }[]) => void;
  const observed: Element[] = [];
  const callbacks = new Map<Element, Callback>();

  class FakeIntersectionObserver {
    private readonly cb: Callback;
    constructor(cb: Callback) {
      this.cb = cb;
    }
    observe(element: Element) {
      observed.push(element);
      callbacks.set(element, this.cb);
    }
    unobserve(element: Element) {
      observed.splice(observed.indexOf(element), 1);
    }
    disconnect() {
      observed.length = 0;
    }
  }

  const stubMotion = (reduce: boolean) => {
    observed.length = 0;
    callbacks.clear();
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), media: query }));
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reveals sections on scroll when motion is allowed", async () => {
    stubMotion(false);
    renderApp(paths.home);
    await heroTitle();
    const root = document.querySelector(".lp-root");
    expect(root).toHaveClass("lp-motion");
    expect(observed.length).toBeGreaterThan(20);
    // The hero phone demo also observes itself (to pause off-screen); take the first scroll-reveal target.
    const first = observed.find((element) => element.hasAttribute("data-reveal"));
    const callback = first && callbacks.get(first);
    if (!first || !callback) throw new Error("nothing observed");
    expect(first).not.toHaveClass("is-revealed");
    callback([{ isIntersecting: true, target: first }]);
    expect(first).toHaveClass("is-revealed");
    // Revealed once, then no longer observed (no ongoing cost).
    expect(observed).not.toContain(first);
  });

  it("hides nothing and observes nothing with reduced motion", async () => {
    stubMotion(true);
    renderApp(paths.home);
    await heroTitle();
    expect(document.querySelector(".lp-root")).not.toHaveClass("lp-motion");
    expect(observed).toHaveLength(0);
  });
});
