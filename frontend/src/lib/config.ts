/** Runtime configuration from build-time environment variables. Contains no secrets by design. */

const DEFAULT_API_BASE_URL = "/api/v1";

function resolveApiBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim() || DEFAULT_API_BASE_URL;
  const isRelative = value.startsWith("/");
  const isHttps = value.startsWith("https://");
  const isLocalHttp = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(value);
  if (!isRelative && !isHttps && !isLocalHttp) {
    throw new Error("VITE_API_BASE_URL must be a relative path or an https:// URL.");
  }
  return value.replace(/\/+$/, "");
}

export const config = {
  apiBaseUrl: resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  /** Request timeout for API calls (ms). */
  apiTimeoutMs: 20_000,
  /** Refresh the access token this long before it expires (ms), to avoid a failed round trip. */
  accessTokenRefreshMarginMs: 30_000,
} as const;
