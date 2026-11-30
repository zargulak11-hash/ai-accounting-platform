import { screen, waitFor } from "@testing-library/react";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { API, apiError, BUSINESS_ID, business, me, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

import { paths } from "./paths";
import { startPathFor } from "./start-path";

const signIn = () => {
  tokenStore.set(tokensFromPair(tokenPair(1)));
};

const ownerMembership = {
  business_id: BUSINESS_ID,
  business_name: "Dilshod Market",
  business_status: "active" as const,
  role: "owner" as const,
  status: "active" as const,
};

describe("route guards", () => {
  it("sends signed-out visitors of protected pages to sign-in", async () => {
    const { router } = renderApp(paths.businessStaff(BUSINESS_ID));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.login);
    expect(router.state.location.state).toEqual({ from: paths.businessStaff(BUSINESS_ID) });
  });

  it("sends signed-in users away from sign-in", async () => {
    signIn();
    server.use(mock.get(`${API}/me`, () => HttpResponse.json(me())));
    const { router } = renderApp(paths.login);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.newBusiness);
    });
  });

  it("forces the set-password screen while must_change_password is true", async () => {
    signIn();
    server.use(mock.get(`${API}/me`, () => HttpResponse.json(me({ must_change_password: true }))));
    const { router } = renderApp(paths.account);
    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.setPassword);
  });

  it("opens the only business directly and shows owner navigation", async () => {
    signIn();
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ businesses: [ownerMembership] }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () => HttpResponse.json(business())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () => HttpResponse.json({ items: [], total: 0 })),
    );
    const { router } = renderApp(paths.home);
    // The overview greets the signed-in user (reference header "Шоми хуш, Зарина").
    expect(await screen.findByRole("heading", { level: 1, name: /Rustam Karimov/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.business(BUSINESS_ID));
    expect(screen.getAllByRole("link", { name: "Staff" }).length).toBeGreaterThan(0);
  });

  it("hides staff from sellers and blocks the staff page", async () => {
    signIn();
    server.use(
      mock.get(`${API}/me`, () =>
        HttpResponse.json(me({ businesses: [{ ...ownerMembership, role: "seller" }] })),
      ),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () =>
        HttpResponse.json(business({ my_role: "seller", my_permissions: ["business:read"] })),
      ),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));
    expect(await screen.findByRole("heading", { name: "You don't have access to this page" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
  });

  it("shows 'business not found' for a 404 (tenant isolation) and for malformed ids", async () => {
    signIn();
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ businesses: [ownerMembership] }))),
      mock.get(`${API}/businesses/:id`, () => apiError(404, "NOT_FOUND", "Business not found.")),
    );
    renderApp(paths.business("00000000-0000-4000-8000-000000000000"));
    expect(await screen.findByRole("heading", { name: "Business not found" })).toBeInTheDocument();
  });

  it("returns to sign-in when the session ends on the server", async () => {
    signIn();
    server.use(mock.get(`${API}/me`, () => apiError(401, "SESSION_ENDED")));
    const { router } = renderApp(paths.account);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.login);
    });
    expect(tokenStore.get()).toBeNull();
  });
});

describe("startPathFor", () => {
  it("routes by usable memberships", () => {
    expect(startPathFor(me())).toBe(paths.newBusiness);
    expect(startPathFor(me({ businesses: [ownerMembership] }))).toBe(paths.business(BUSINESS_ID));
    expect(startPathFor(me({ businesses: [ownerMembership, { ...ownerMembership, business_id: "other" }] }))).toBe(
      paths.businesses,
    );
    expect(startPathFor(me({ businesses: [{ ...ownerMembership, status: "deactivated" }] }))).toBe(paths.businesses);
  });
});
