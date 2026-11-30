/**
 * Authentication calls (verified against backend app/api/v1/auth.py, commit 6b48899):
 *   POST /auth/login            public            → 200 AuthResponse
 *   POST /auth/register         public            → 201 AuthResponse
 *   POST /auth/logout           refresh token     → 204 (always)
 *   POST /me/change-password    Bearer (also during a forced change) → 204, no new tokens
 * Tokens are kept in memory only (TokenStore); nothing is written to browser storage.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { apiClient, http, tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import type { AuthResponse, ChangePasswordRequest, LoginRequest, RegisterRequest } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { queryKeys } from "@/lib/query-keys";

export async function login(body: LoginRequest): Promise<AuthResponse> {
  const response = await http.post<AuthResponse>("/auth/login", body, { skipAuth: true });
  return response.data;
}

export async function register(body: RegisterRequest): Promise<AuthResponse> {
  const response = await http.post<AuthResponse>("/auth/register", body, { skipAuth: true });
  return response.data;
}

export async function changePassword(body: ChangePasswordRequest): Promise<void> {
  await http.post("/me/change-password", body);
}

/** Best-effort server sign-out: the backend always answers 204; network failures are ignored. */
async function logoutOnServer(refreshToken: string): Promise<void> {
  try {
    await http.post("/auth/logout", { refresh_token: refreshToken }, { skipAuth: true, timeout: 5000 });
  } catch {
    // The local session is cleared regardless; the server session expires on its own.
  }
}

/**
 * Starts the in-memory session after sign-in / sign-up and switches the interface to the
 * user's saved language (approved: backend `preferred_language` wins after sign-in).
 * The route guards then navigate (to the remembered page, the start page, or "Set a new password").
 */
export function useStartSession() {
  const queryClient = useQueryClient();
  const { setLanguage } = useI18n();
  return useCallback(
    (result: AuthResponse) => {
      queryClient.clear();
      setLanguage(result.user.preferred_language);
      tokenStore.set(tokensFromPair(result.tokens));
    },
    [queryClient, setLanguage],
  );
}

/**
 * Signs out: ends the server session, then always clears the local one. The route guard then opens
 * sign-in WITHOUT a "return to" page (reason "signed-out"), so the next person on a shared device starts fresh.
 */
export function useSignOut() {
  return useCallback(async () => {
    const tokens = tokenStore.get();
    if (tokens) await logoutOnServer(tokens.refreshToken);
    apiClient.endSession("signed-out");
  }, []);
}

/** After a password change the backend clears `must_change_password`; reload /me so guards update. */
export function useRefreshMe() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: queryKeys.me }), [queryClient]);
}
