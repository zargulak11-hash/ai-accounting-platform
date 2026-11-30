/** Application-wide API singletons. Feature code imports `http` from here. */

import { config } from "@/lib/config";
import { createEmitter } from "@/lib/events";

import { createApiClient, type SessionEndReason } from "./client";
import { createMemoryTokenStore } from "./token-store";

export type SessionEvent = { type: "ended"; reason: SessionEndReason } | { type: "password-change-required" };

export const sessionEvents = createEmitter<SessionEvent>();

/** Memory-only token store (approved strategy). Replace here to change the storage strategy. */
export const tokenStore = createMemoryTokenStore();

export const apiClient = createApiClient({
  baseURL: config.apiBaseUrl,
  timeoutMs: config.apiTimeoutMs,
  refreshMarginMs: config.accessTokenRefreshMarginMs,
  tokenStore,
  onSessionEnded: (reason) => {
    sessionEvents.emit({ type: "ended", reason });
  },
  onPasswordChangeRequired: () => {
    sessionEvents.emit({ type: "password-change-required" });
  },
});

export const http = apiClient.http;

export { ApiError, isApiError, toApiError } from "./errors";
export type * from "./types";
