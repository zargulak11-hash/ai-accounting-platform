/**
 * Centralized HTTP client for the FINLEDIQ API.
 *
 * - Adds `Authorization: Bearer <access token>` to every request except public auth endpoints (`skipAuth`).
 * - Refreshes tokens proactively shortly before the access token expires, and reactively on
 *   401 TOKEN_EXPIRED (then retries the request once).
 * - SINGLE-FLIGHT refresh: concurrent callers share one in-flight `POST /auth/refresh`. This matters
 *   because the backend rotates the refresh token and treats a replayed old token as theft.
 * - Ends the session (clears tokens) on SESSION_ENDED / INVALID_REFRESH_TOKEN / NOT_AUTHENTICATED.
 * - Converts every failure to a typed `ApiError`.
 * - Never logs tokens, request bodies or response bodies.
 */

import axios, { isAxiosError, type AxiosInstance } from "axios";

import { ApiError, SESSION_ENDING_CODES, toApiError } from "./errors";
import { tokensFromPair, type Tokens, type TokenStore } from "./token-store";
import type { TokenPair } from "./types";

declare module "axios" {
  interface AxiosRequestConfig {
    /** Public endpoint: send no Authorization header and skip session handling. */
    skipAuth?: boolean;
    /** Internal: request was already retried after a token refresh. */
    authRetried?: boolean;
    /** Internal: access token attached to this request (to detect a refresh done by another request). */
    sentAccessToken?: string;
  }
}

export type SessionEndReason = "expired" | "ended" | "signed-out";

export interface ApiClientOptions {
  baseURL: string;
  timeoutMs: number;
  tokenStore: TokenStore;
  /** Refresh this many ms before the access token expires. */
  refreshMarginMs: number;
  onSessionEnded?: (reason: SessionEndReason) => void;
  onPasswordChangeRequired?: () => void;
  now?: () => number;
}

export interface ApiClient {
  http: AxiosInstance;
  /** Single-flight token refresh; resolves with the new tokens. */
  refreshTokens: () => Promise<Tokens>;
  /** Clears local tokens and notifies listeners (no network call). */
  endSession: (reason: SessionEndReason) => void;
}

const notAuthenticated = () =>
  new ApiError({ status: 401, code: "NOT_AUTHENTICATED", message: "Please sign in to continue." });

export function createApiClient(options: ApiClientOptions): ApiClient {
  const { tokenStore, refreshMarginMs, onSessionEnded, onPasswordChangeRequired } = options;
  const now = options.now ?? Date.now;
  const axiosConfig = {
    baseURL: options.baseURL,
    timeout: options.timeoutMs,
    headers: { Accept: "application/json" },
    withCredentials: false,
  };

  const http = axios.create(axiosConfig);
  /** Separate instance without interceptors, used only for the refresh call itself. */
  const refreshHttp = axios.create(axiosConfig);

  let refreshInFlight: Promise<Tokens> | null = null;

  function endSession(reason: SessionEndReason): void {
    if (tokenStore.get() === null) return;
    tokenStore.clear();
    onSessionEnded?.(reason);
  }

  async function performRefresh(): Promise<Tokens> {
    const current = tokenStore.get();
    if (current === null) throw notAuthenticated();
    if (current.refreshTokenExpiresAt <= now()) {
      endSession("expired");
      throw new ApiError({ status: 401, code: "SESSION_ENDED", message: "Your session has ended." });
    }
    try {
      const response = await refreshHttp.post<TokenPair>("/auth/refresh", {
        refresh_token: current.refreshToken,
      });
      // The user may have signed out while the refresh was in flight: never resurrect the session.
      const latest = tokenStore.get();
      if (latest === null) throw notAuthenticated();
      if (latest.refreshToken !== current.refreshToken) return latest;
      const tokens = tokensFromPair(response.data, now());
      tokenStore.set(tokens);
      return tokens;
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 401) endSession("expired");
      throw apiError;
    }
  }

  function refreshTokens(): Promise<Tokens> {
    refreshInFlight ??= performRefresh().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  http.interceptors.request.use(async (requestConfig) => {
    if (requestConfig.skipAuth) return requestConfig;
    let tokens = tokenStore.get();
    if (tokens !== null && (refreshInFlight !== null || tokens.accessTokenExpiresAt - refreshMarginMs <= now())) {
      tokens = await refreshTokens();
    }
    if (tokens !== null) {
      requestConfig.headers.set("Authorization", `Bearer ${tokens.accessToken}`);
      requestConfig.sentAccessToken = tokens.accessToken;
    }
    return requestConfig;
  });

  http.interceptors.response.use(undefined, async (error: unknown) => {
    const apiError = toApiError(error);
    const requestConfig = isAxiosError(error) ? error.config : undefined;

    if (requestConfig && !requestConfig.skipAuth) {
      if (apiError.code === "TOKEN_EXPIRED" && !requestConfig.authRetried) {
        requestConfig.authRetried = true;
        const current = tokenStore.get();
        if (current !== null) {
          // Another request may already have refreshed; only refresh if we sent the current token.
          if (current.accessToken === requestConfig.sentAccessToken) await refreshTokens();
          return http.request(requestConfig);
        }
      }
      if (SESSION_ENDING_CODES.has(apiError.code) || apiError.code === "TOKEN_EXPIRED") {
        endSession("ended");
      } else if (apiError.code === "PASSWORD_CHANGE_REQUIRED") {
        onPasswordChangeRequired?.();
      }
    }
    throw apiError;
  });

  return { http, refreshTokens, endSession };
}
