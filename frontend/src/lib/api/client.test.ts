import { http as mock, HttpResponse, delay } from "msw";
import { describe, expect, it, vi } from "vitest";

import { API, apiError, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";

import { createApiClient } from "./client";
import { ApiError } from "./errors";
import { createMemoryTokenStore, tokensFromPair } from "./token-store";

function setup({ accessValidForMs = 10 * 60_000 } = {}) {
  const tokenStore = createMemoryTokenStore();
  const onSessionEnded = vi.fn();
  const onPasswordChangeRequired = vi.fn();
  const client = createApiClient({
    baseURL: "http://localhost/api/v1",
    timeoutMs: 5000,
    refreshMarginMs: 30_000,
    tokenStore,
    onSessionEnded,
    onPasswordChangeRequired,
  });
  const initial = tokensFromPair(tokenPair(1));
  tokenStore.set({ ...initial, accessTokenExpiresAt: Date.now() + accessValidForMs });
  return { ...client, tokenStore, onSessionEnded, onPasswordChangeRequired };
}

/** Protected endpoint that accepts only the given access token and answers TOKEN_EXPIRED otherwise. */
function protectedEndpoint(validToken: string) {
  return mock.get(`${API}/me`, ({ request }) =>
    request.headers.get("Authorization") === `Bearer ${validToken}`
      ? HttpResponse.json({ ok: true })
      : apiError(401, "TOKEN_EXPIRED"),
  );
}

describe("API client — authentication", () => {
  it("sends the access token as a Bearer header", async () => {
    const { http } = setup();
    let authorization: string | null = null;
    server.use(
      mock.get(`${API}/me`, ({ request }) => {
        authorization = request.headers.get("Authorization");
        return HttpResponse.json({ ok: true });
      }),
    );
    await http.get("/me");
    expect(authorization).toBe("Bearer access-1");
  });

  it("sends no Authorization header to public endpoints (skipAuth)", async () => {
    const { http } = setup();
    let authorization: string | null = "unset";
    server.use(
      mock.post(`${API}/auth/login`, ({ request }) => {
        authorization = request.headers.get("Authorization");
        return HttpResponse.json({ ok: true });
      }),
    );
    await http.post("/auth/login", {}, { skipAuth: true });
    expect(authorization).toBeNull();
  });

  it("on TOKEN_EXPIRED refreshes once with the refresh token, stores the new pair and retries", async () => {
    const { http, tokenStore } = setup();
    const refreshBodies: unknown[] = [];
    server.use(
      protectedEndpoint("access-2"),
      mock.post(`${API}/auth/refresh`, async ({ request }) => {
        refreshBodies.push(await request.json());
        return HttpResponse.json(tokenPair(2));
      }),
    );

    const response = await http.get("/me");

    expect(response.data).toEqual({ ok: true });
    expect(refreshBodies).toEqual([{ refresh_token: "refresh-1" }]);
    expect(tokenStore.get()?.accessToken).toBe("access-2");
    expect(tokenStore.get()?.refreshToken).toBe("refresh-2");
  });

  it("single-flight: concurrent expired requests share ONE refresh call", async () => {
    const { http } = setup();
    let refreshCalls = 0;
    server.use(
      protectedEndpoint("access-2"),
      mock.post(`${API}/auth/refresh`, async () => {
        refreshCalls += 1;
        await delay(30);
        return HttpResponse.json(tokenPair(2));
      }),
    );

    const results = await Promise.all([http.get("/me"), http.get("/me"), http.get("/me"), http.get("/me")]);

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(refreshCalls).toBe(1);
  });

  it("refreshes proactively when the access token is about to expire", async () => {
    const { http, tokenStore } = setup({ accessValidForMs: 5_000 });
    let refreshCalls = 0;
    server.use(
      protectedEndpoint("access-2"),
      mock.post(`${API}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json(tokenPair(2));
      }),
    );

    await http.get("/me");

    expect(refreshCalls).toBe(1);
    expect(tokenStore.get()?.accessToken).toBe("access-2");
  });

  it("ends the session when the refresh token is rejected", async () => {
    const { http, tokenStore, onSessionEnded } = setup();
    server.use(protectedEndpoint("never"), mock.post(`${API}/auth/refresh`, () => apiError(401, "INVALID_REFRESH_TOKEN")));

    const error: unknown = await http.get("/me").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("INVALID_REFRESH_TOKEN");
    expect(tokenStore.get()).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledWith("expired");
  });

  it.each(["SESSION_ENDED", "NOT_AUTHENTICATED"])("ends the session on %s", async (code) => {
    const { http, tokenStore, onSessionEnded } = setup();
    server.use(mock.get(`${API}/me`, () => apiError(401, code)));

    await expect(http.get("/me")).rejects.toMatchObject({ code, status: 401 });
    expect(tokenStore.get()).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledWith("ended");
  });

  it("signals PASSWORD_CHANGE_REQUIRED without ending the session", async () => {
    const { http, tokenStore, onPasswordChangeRequired, onSessionEnded } = setup();
    server.use(mock.get(`${API}/businesses`, () => apiError(403, "PASSWORD_CHANGE_REQUIRED")));

    await expect(http.get("/businesses")).rejects.toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    expect(onPasswordChangeRequired).toHaveBeenCalledOnce();
    expect(onSessionEnded).not.toHaveBeenCalled();
    expect(tokenStore.get()).not.toBeNull();
  });

  it("does not resurrect a session that was signed out while a refresh was in flight", async () => {
    const { http, tokenStore } = setup();
    server.use(
      protectedEndpoint("access-2"),
      mock.post(`${API}/auth/refresh`, async () => {
        await delay(30);
        return HttpResponse.json(tokenPair(2));
      }),
    );

    const pending = http.get("/me").catch((e: unknown) => e);
    await delay(5);
    tokenStore.clear(); // user signs out

    expect(await pending).toBeInstanceOf(ApiError);
    expect(tokenStore.get()).toBeNull();
  });

  it("never writes tokens to localStorage or sessionStorage", async () => {
    const { http } = setup();
    server.use(protectedEndpoint("access-2"), mock.post(`${API}/auth/refresh`, () => HttpResponse.json(tokenPair(2))));

    await http.get("/me");

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
