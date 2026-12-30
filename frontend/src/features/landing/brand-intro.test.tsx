import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { paths } from "@/routes/paths";
import { API, me, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

import { landingEn } from "./messages/en";

const SEEN_KEY = "finlediq.introSeen";
const root = document.documentElement;
const intro = () => screen.queryByTestId("brand-intro");
const heroTitle = () => screen.findByRole("heading", { level: 1, name: landingEn["hero.title"] });

/**
 * The intro renders at once (it is not part of the lazily loaded landing chunk), so tests find it directly instead of
 * waiting for the landing page — under a loaded parallel test run that wait could outlast the intro's own timers.
 */
const findIntro = () => screen.findByTestId("brand-intro");

/** The intro, with its logo image reported as loaded (jsdom loads no images). */
async function playingIntro() {
  const overlay = await findIntro();
  const [symbol] = overlay.querySelectorAll("img");
  if (!symbol) throw new Error("no logo");
  fireEvent.load(symbol);
  return overlay;
}

afterEach(() => {
  vi.unstubAllGlobals();
  root.removeAttribute("data-public-home");
});

describe("brand intro", () => {
  it("uses the supplied FINLEDIQ logo artwork: symbol and wordmark crops of the same image", async () => {
    renderApp(paths.home);
    const images = [...(await findIntro()).querySelectorAll("img")];
    expect(images).toHaveLength(2);
    expect(images.map((image) => image.className)).toEqual(["fi-crop fi-crop--symbol", "fi-crop fi-crop--name"]);
    for (const image of images) expect(image.getAttribute("src")).toMatch(/finlediq-logo\.webp/);
  });

  it("waits for the logo, plays over the landing page, then hands over to it", async () => {
    renderApp(paths.home);
    const overlay = await findIntro();
    // Phase 1 only (background) until the logo has loaded.
    expect(overlay).toHaveClass("is-loading");
    expect(root).toHaveAttribute("data-lp-intro");
    expect(window.sessionStorage.getItem(SEEN_KEY)).toBe("1");

    await playingIntro();
    expect(overlay).toHaveClass("is-playing");

    // A child animation finishing (e.g. the symbol) does not end it; the overlay's own exit fade does.
    const symbol = overlay.querySelector(".fi-symbol");
    if (!symbol) throw new Error("no symbol");
    fireEvent.animationEnd(symbol);
    expect(intro()).toBeInTheDocument();
    fireEvent.animationEnd(overlay);
    expect(intro()).not.toBeInTheDocument();
    expect(root).not.toHaveAttribute("data-lp-intro");
    // The landing page is there and usable.
    expect(await heroTitle()).toBeInTheDocument();
  });

  it("has a keyboard-reachable Skip button, first in tab order", async () => {
    const user = userEvent.setup();
    renderApp(paths.home);
    const overlay = await playingIntro();
    await user.tab();
    const skip = screen.getByRole("button", { name: "Skip intro" });
    expect(skip).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(overlay).toHaveClass("is-skipping");
    fireEvent.animationEnd(overlay);
    expect(intro()).not.toBeInTheDocument();
  });

  it("can also be skipped with Escape", async () => {
    renderApp(paths.home);
    const overlay = await playingIntro();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(overlay).toHaveClass("is-skipping");
  });

  it("can also be skipped with a click anywhere", async () => {
    renderApp(paths.home);
    const overlay = await playingIntro();
    fireEvent.click(overlay);
    expect(overlay).toHaveClass("is-skipping");
  });

  it("steps aside at once if the logo fails to load", async () => {
    renderApp(paths.home);
    const image = (await findIntro()).querySelector("img");
    if (!image) throw new Error("no logo");
    fireEvent.error(image);
    expect(intro()).not.toBeInTheDocument();
    expect(root).not.toHaveAttribute("data-lp-intro");
  });

  it("goes straight to the website if the logo is not ready within 2 s", async () => {
    renderApp(paths.home);
    await findIntro();
    await waitFor(() => expect(intro()).not.toBeInTheDocument(), { timeout: 3000 });
  });

  it("removes itself after the play time even if CSS animations never run", async () => {
    renderApp(paths.home);
    await playingIntro();
    // Logo ready: no longer limited by the 2 s load timeout…
    await new Promise((resolve) => setTimeout(resolve, 2300));
    expect(intro()).toBeInTheDocument();
    // …but by the 4.3 s play cap.
    await waitFor(() => expect(intro()).not.toBeInTheDocument(), { timeout: 3000 });
  }, 10_000);

  it("is not replayed in the same tab session, also after leaving / and coming back", async () => {
    const { router } = renderApp(paths.home);
    const overlay = await playingIntro();
    fireEvent.animationEnd(overlay);
    await act(() => router.navigate(paths.login));
    await act(() => router.navigate(paths.home));
    await heroTitle();
    expect(intro()).not.toBeInTheDocument();
  });

  it("is not shown with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }));
    renderApp(paths.home);
    await heroTitle();
    expect(intro()).not.toBeInTheDocument();
    expect(root).not.toHaveAttribute("data-lp-intro");
  });

  it("is never shown to signed-in users, who go straight to their start page", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    const member = { business_status: "active", role: "owner", status: "active" } as const;
    server.use(
      mock.get(`${API}/me`, () =>
        HttpResponse.json(
          me({
            businesses: [
              { ...member, business_id: "a", business_name: "A" },
              { ...member, business_id: "b", business_name: "B" },
            ],
          }),
        ),
      ),
    );
    const { router } = renderApp(paths.home);
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.businesses));
    expect(intro()).not.toBeInTheDocument();
    expect(root).not.toHaveAttribute("data-lp-intro");
  });

  it("keeps the app theme, switches the first-paint colour back to lavender, and drops it when leaving /", async () => {
    root.setAttribute("data-public-home", "intro");
    const theme = root.dataset.theme;
    const { router } = renderApp(paths.home);
    const overlay = await playingIntro();
    expect(root.dataset.theme).toBe(theme);
    fireEvent.animationEnd(overlay);
    expect(root.getAttribute("data-public-home")).toBe("");
    await act(() => router.navigate(paths.login));
    await waitFor(() => expect(root).not.toHaveAttribute("data-public-home"));
    expect(root.dataset.theme).toBe(theme);
  });
});
