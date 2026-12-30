import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { routes, webAppRoutes } from "@/app/router";
import { landingEn } from "@/features/landing/messages/en";
import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { BUSINESS_ID, tokenPair } from "@/test/fixtures";
import { renderLandingOnly, renderWebsite } from "@/test/render-app";

import { paths } from "./paths";

/** The website as served: the landing page at "/" plus the full web app (sign-in, sign-up, business pages). */
describe("served website routes (Module 01 Desktop restored)", () => {
  it("serves the full web app", () => {
    expect(routes).toBe(webAppRoutes);
  });

  it("serves the sign-in page at /login instead of redirecting to the download section", async () => {
    const { router } = renderWebsite(paths.login);
    expect(await screen.findByRole("button", { name: /sign in/i }, { timeout: 10_000 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.login);
    expect(router.state.location.hash).toBe("");
  });
});

/** The kept, unserved landing-only tree (`mobileOnlyRoutes`); switched off while the web app is served. */
describe("landing-only website routes (kept, not served)", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  const switchedOff = [
    paths.login,
    paths.register,
    paths.setPassword,
    paths.businesses,
    paths.newBusiness,
    paths.account,
    paths.business(BUSINESS_ID),
    paths.businessProfile(BUSINESS_ID),
    paths.businessSettings(BUSINESS_ID),
    paths.businessStaff(BUSINESS_ID),
    paths.products(BUSINESS_ID),
    paths.newProduct(BUSINESS_ID),
    paths.product(BUSINESS_ID, "p1"),
    paths.editProduct(BUSINESS_ID, "p1"),
    paths.categories(BUSINESS_ID),
  ];

  it.each(switchedOff)("%s leads to /#download (the landing page's Android section)", async (path) => {
    const { router } = renderLandingOnly(path);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.home);
    });
    expect(router.state.location.hash).toBe("#download");
    expect(
      await screen.findByRole("region", { name: landingEn["download.title"] }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(document.querySelector("input[type=password]")).toBeNull();
  });

  it("opens the download section when the address names it", async () => {
    renderLandingOnly(paths.login);
    const section = await screen.findByRole("region", { name: landingEn["download.title"] }, { timeout: 10_000 });
    await waitFor(() => {
      expect(section).toHaveFocus();
    });
  });

  it("shows the landing page at / even with app tokens in memory (no web app to continue to)", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    const { router } = renderLandingOnly(paths.home);
    expect(await screen.findByRole("heading", { level: 1, name: landingEn["hero.title"] })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.home);
  });

  it("still shows Not found for unknown addresses", async () => {
    renderLandingOnly("/no-such-page");
    expect(await screen.findByRole("heading")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: landingEn["hero.title"] })).not.toBeInTheDocument();
  });
});
