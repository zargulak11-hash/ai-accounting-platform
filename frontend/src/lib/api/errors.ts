/**
 * Typed API errors.
 *
 * Every failed request is converted to an `ApiError`. Branch on `code` (stable backend contract),
 * never on `message` text. Frontend-only codes (no response from the server) are prefixed `CLIENT_`.
 */

import { isAxiosError } from "axios";

import type { ApiErrorDetail, ApiErrorEnvelope } from "./types";

export const CLIENT_ERROR_CODES = {
  network: "CLIENT_NETWORK_ERROR",
  timeout: "CLIENT_TIMEOUT",
  unexpected: "CLIENT_UNEXPECTED_RESPONSE",
} as const;

/** Backend codes after which the browser session is over (sign-in screen). */
export const SESSION_ENDING_CODES: ReadonlySet<string> = new Set([
  "NOT_AUTHENTICATED",
  "SESSION_ENDED",
  "INVALID_REFRESH_TOKEN",
]);

export class ApiError extends Error {
  override readonly name = "ApiError";
  /** HTTP status, or null when no response was received. */
  readonly status: number | null;
  readonly code: string;
  readonly details: readonly ApiErrorDetail[];
  readonly requestId: string | null;
  /** Seconds from the `Retry-After` header (429), when readable. */
  readonly retryAfterSeconds: number | null;

  constructor(init: {
    status: number | null;
    code: string;
    message: string;
    details?: readonly ApiErrorDetail[];
    requestId?: string | null;
    retryAfterSeconds?: number | null;
  }) {
    super(init.message);
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? [];
    this.requestId = init.requestId ?? null;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  get isClientError(): boolean {
    return this.status !== null && this.status >= 400 && this.status < 500;
  }

  /** Field-level messages keyed by field name (first message per field). */
  fieldErrors(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const detail of this.details) {
      result[detail.field] ??= detail.message;
    }
    return result;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Validates the documented error envelope instead of assuming it. */
export function parseErrorEnvelope(body: unknown): ApiErrorEnvelope["error"] | null {
  if (!isRecord(body) || !isRecord(body.error)) return null;
  const { code, message, details, request_id: requestId } = body.error;
  if (typeof code !== "string" || typeof message !== "string") return null;
  const parsedDetails: ApiErrorDetail[] = Array.isArray(details)
    ? details.flatMap((d: unknown) =>
        isRecord(d) && typeof d.field === "string" && typeof d.message === "string"
          ? [{ field: d.field, message: d.message }]
          : [],
      )
    : [];
  return {
    code,
    message,
    details: parsedDetails,
    request_id: typeof requestId === "string" ? requestId : null,
  };
}

function headerValue(headers: unknown, name: string): string | null {
  if (!isRecord(headers)) return null;
  const getter = headers.get;
  if (typeof getter === "function") {
    const value: unknown = getter.call(headers, name);
    return typeof value === "string" ? value : null;
  }
  const value = headers[name.toLowerCase()];
  return typeof value === "string" ? value : null;
}

function parseRetryAfter(raw: string | null): number | null {
  if (raw === null) return null;
  const seconds = Number.parseInt(raw, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** Converts anything thrown by Axios (or our own code) into an ApiError. */
export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;

  if (isAxiosError(error)) {
    const response = error.response;
    if (!response) {
      const timedOut = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
      return new ApiError({
        status: null,
        code: timedOut ? CLIENT_ERROR_CODES.timeout : CLIENT_ERROR_CODES.network,
        message: timedOut ? "The server took too long to respond." : "The server could not be reached.",
      });
    }
    const headerRequestId = headerValue(response.headers, "x-request-id");
    const envelope = parseErrorEnvelope(response.data);
    if (envelope) {
      return new ApiError({
        status: response.status,
        code: envelope.code,
        message: envelope.message,
        details: envelope.details,
        requestId: envelope.request_id ?? headerRequestId,
        retryAfterSeconds: parseRetryAfter(headerValue(response.headers, "retry-after")),
      });
    }
    return new ApiError({
      status: response.status,
      code: CLIENT_ERROR_CODES.unexpected,
      message: "The server returned an unexpected response.",
      requestId: headerRequestId,
    });
  }

  return new ApiError({
    status: null,
    code: CLIENT_ERROR_CODES.unexpected,
    message: error instanceof Error ? error.message : "Unexpected error.",
  });
}
