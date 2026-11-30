/**
 * Token storage.
 *
 * DECISION (Madina, 2026-11-28): access AND refresh tokens are kept in memory only.
 * They are never written to localStorage, sessionStorage, cookies, IndexedDB or logs.
 * Consequence: reloading or closing the tab ends the browser-side session (the user signs in again).
 *
 * The `TokenStore` interface is the only thing the API client depends on, so a different strategy
 * (e.g. HttpOnly cookies, once the backend supports them) replaces this file without touching callers.
 */

import type { TokenPair } from "./types";

export interface Tokens {
  accessToken: string;
  /** Epoch ms when the access token expires (computed from `access_token_expires_in`). */
  accessTokenExpiresAt: number;
  refreshToken: string;
  /** Epoch ms of the absolute session end (`refresh_token_expires_at`). */
  refreshTokenExpiresAt: number;
}

export interface TokenStore {
  get(): Tokens | null;
  set(tokens: Tokens): void;
  clear(): void;
  /** Called after every change; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export function tokensFromPair(pair: TokenPair, now: number = Date.now()): Tokens {
  const refreshExpiry = Date.parse(pair.refresh_token_expires_at);
  return {
    accessToken: pair.access_token,
    accessTokenExpiresAt: now + pair.access_token_expires_in * 1000,
    refreshToken: pair.refresh_token,
    refreshTokenExpiresAt: Number.isNaN(refreshExpiry) ? Number.POSITIVE_INFINITY : refreshExpiry,
  };
}

export function createMemoryTokenStore(): TokenStore {
  let current: Tokens | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    get: () => current,
    set(tokens) {
      current = Object.freeze({ ...tokens });
      notify();
    },
    clear() {
      if (current === null) return;
      current = null;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
