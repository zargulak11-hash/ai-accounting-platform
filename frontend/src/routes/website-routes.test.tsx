import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { routes, webAppRoutes } from "@/app/router";
import { landingEn } from "@/features/landing/messages/en";
import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { BUSINESS_ID, tokenPair } from "@/test/fixtures";
import { renderWebsite } from "@/test/render-app";

import { paths } from "./paths";

/**
 * The website as served: FINLEDIQ's accounting product is the Android app, so the website's own sign-in,
 * sign-up, business and accounting pages are switched off and lead to the landing page's download section.
 */
describe("mobile-only website routes", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("serves the website without the web app", () => {
    expect(routes).not.toBe(webAppRoutes);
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
    const { router } = renderWebsite(path);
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
    renderWebsite(paths.login);
    const section = await screen.findByRole("region", { name: landingEn["download.title"] }, { timeout: 10_000 });
    await waitFor(() => {
      expect(section).toHaveFocus();
    });
  });

  it("shows the landing page at / even with app tokens in memory (no web app to continue to)", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    const { router } = renderWebsite(paths.home);
    expect(await screen.findByRole("heading", { level: 1, name: landingEn["hero.title"] })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.home);
  });

  it("still shows Not found for unknown addresses", async () => {
    renderWebsite("/no-such-page");
    expect(await screen.findByRole("heading")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: landingEn["hero.title"] })).not.toBeInTheDocument();
  });
});
