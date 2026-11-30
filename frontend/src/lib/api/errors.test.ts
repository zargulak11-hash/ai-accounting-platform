import axios from "axios";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { API, apiError } from "@/test/fixtures";
import { server } from "@/test/msw-server";

import { CLIENT_ERROR_CODES, parseErrorEnvelope, toApiError } from "./errors";

const client = axios.create({ baseURL: "http://localhost/api/v1" });

async function failure(): Promise<unknown> {
  return client.get("/x").then(
    () => {
      throw new Error("expected the request to fail");
    },
    (error: unknown) => error,
  );
}

describe("toApiError", () => {
  it("parses the backend error envelope, field details, request id and Retry-After", async () => {
    server.use(
      mock.get(`${API}/x`, () =>
        apiError(
          429,
          "ACCOUNT_TEMPORARILY_LOCKED",
          "Too many failed sign-in attempts. Try again in 15 minute(s).",
          [{ field: "phone", message: "msg" }],
          { "Retry-After": "900" },
        ),
      ),
    );
    const error = toApiError(await failure());
    expect(error).toMatchObject({
      status: 429,
      code: "ACCOUNT_TEMPORARILY_LOCKED",
      requestId: "req-123",
      retryAfterSeconds: 900,
    });
    expect(error.fieldErrors()).toEqual({ phone: "msg" });
  });

  it("maps a response without the envelope to CLIENT_UNEXPECTED_RESPONSE (keeps the header request id)", async () => {
    server.use(
      mock.get(`${API}/x`, () => new HttpResponse("<html>Bad gateway</html>", { status: 502, headers: { "X-Request-ID": "abc" } })),
    );
    expect(toApiError(await failure())).toMatchObject({
      status: 502,
      code: CLIENT_ERROR_CODES.unexpected,
      requestId: "abc",
    });
  });

  it("maps a network failure to CLIENT_NETWORK_ERROR with no status", async () => {
    server.use(mock.get(`${API}/x`, () => HttpResponse.error()));
    expect(toApiError(await failure())).toMatchObject({ status: null, code: CLIENT_ERROR_CODES.network });
  });
});

describe("parseErrorEnvelope", () => {
  it("rejects bodies that do not match the documented shape", () => {
    expect(parseErrorEnvelope(null)).toBeNull();
    expect(parseErrorEnvelope({ detail: "Not Found" })).toBeNull();
    expect(parseErrorEnvelope({ error: { code: 1, message: "x" } })).toBeNull();
  });

  it("drops malformed detail entries", () => {
    expect(
      parseErrorEnvelope({ error: { code: "X", message: "m", details: [{ field: "a", message: "b" }, { field: 3 }] } }),
    ).toEqual({ code: "X", message: "m", details: [{ field: "a", message: "b" }], request_id: null });
  });
});
