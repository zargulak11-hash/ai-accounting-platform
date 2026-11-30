/**
 * Phase D flows against the real route tree and providers, with the API mocked (MSW) in the exact
 * shapes of backend/app/schemas/auth.py. Covers success paths, every documented error code,
 * the forced password change, sign-out, and the memory-only token rule.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { paths } from "@/routes/paths";
import { API, apiError, authResponse, BUSINESS_ID, business, me, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

const PHONE = "+992901234567";
const membership = {
  business_id: BUSINESS_ID,
  business_name: "Dilshod Market",
  business_status: "active" as const,
  role: "owner" as const,
  status: "active" as const,
};

function captureBody(target: { body?: unknown }) {
  return async ({ request }: { request: Request }) => {
    target.body = await request.json();
  };
}

/** Business overview endpoints, for flows that end on the overview. */
function overviewHandlers() {
  return [
    mock.get(`${API}/businesses/${BUSINESS_ID}`, () => HttpResponse.json(business())),
    mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings())),
    mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () => HttpResponse.json({ items: [], total: 0 })),
  ];
}

function onlyLanguageInStorage() {
  const keys = Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i));
  expect(keys.every((key) => key === "finlediq.language")).toBe(true);
  expect(window.sessionStorage.length).toBe(0);
}

// =============================================================================================== sign in

describe("Sign in", () => {
  it("signs in, keeps tokens in memory only, applies the saved language and opens the business", async () => {
    const user = userEvent.setup();
    const sent: { body?: unknown } = {};
    server.use(
      mock.post(`${API}/auth/login`, async (info) => {
        await captureBody(sent)(info);
        return HttpResponse.json(authResponse({ preferred_language: "ru" }));
      }),
      mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "ru", businesses: [membership] }))),
      ...overviewHandlers(),
    );
    const { router } = renderApp(paths.login);

    await user.type(await screen.findByLabelText("Phone number"), "+992 90 123 45 67");
    await user.type(screen.getByLabelText("Password"), "Dushanbe-2026");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.business(BUSINESS_ID));
    });
    expect(sent.body).toEqual({ phone: "+992 90 123 45 67", password: "Dushanbe-2026" });
    expect(tokenStore.get()?.refreshToken).toBe("refresh-1");
    expect(document.documentElement.lang).toBe("ru");
    onlyLanguageInStorage();
  });

  it("returns to the page the user originally opened", async () => {
    const user = userEvent.setup();
    server.use(
      mock.post(`${API}/auth/login`, () => HttpResponse.json(authResponse({ preferred_language: "en" }))),
      mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "en", businesses: [membership] }))),
    );
    const { router } = renderApp(paths.account);

    await user.type(await screen.findByLabelText("Phone number"), PHONE);
    await user.type(screen.getByLabelText("Password"), "Dushanbe-2026");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { level: 1, name: "My account" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.account);
  });

  it("opens 'Set a new password' when the backend requires it", async () => {
    const user = userEvent.setup();
    server.use(
      mock.post(`${API}/auth/login`, () =>
        HttpResponse.json(authResponse({ preferred_language: "en", must_change_password: true })),
      ),
      mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "en", must_change_password: true }))),
    );
    const { router } = renderApp(paths.login);

    await user.type(await screen.findByLabelText("Phone number"), PHONE);
    await user.type(screen.getByLabelText("Password"), "Temp-2026x");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(paths.setPassword);
  });

  it("shows INVALID_CREDENTIALS without storing anything", async () => {
    const user = userEvent.setup();
    server.use(mock.post(`${API}/auth/login`, () => apiError(401, "INVALID_CREDENTIALS")));
    renderApp(paths.login);

    await user.type(await screen.findByLabelText("Phone number"), PHONE);
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The phone number or password is incorrect.");
    expect(tokenStore.get()).toBeNull();
  });

  it("shows the lockout time from Retry-After (429 ACCOUNT_TEMPORARILY_LOCKED)", async () => {
    const user = userEvent.setup();
    server.use(
      mock.post(`${API}/auth/login`, () =>
        apiError(429, "ACCOUNT_TEMPORARILY_LOCKED", "Too many failed sign-in attempts. Try again in 15 minute(s).", [], {
          "Retry-After": "900",
        }),
      ),
    );
    renderApp(paths.login);

    await user.type(await screen.findByLabelText("Phone number"), PHONE);
    await user.type(screen.getByLabelText("Password"), "Dushanbe-2026");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 15 minute(s).");
  });

  it("validates required fields without calling the backend, and shows the seller hint", async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      mock.post(`${API}/auth/login`, () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    renderApp(paths.login);

    await user.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(await screen.findAllByText("This field is required.")).toHaveLength(2);
    expect(called).toBe(false);
    expect(screen.getByText("Sellers: ask your business owner to reset your password.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /forgot/i })).not.toBeInTheDocument();
  });
});

// =============================================================================================== sign up

describe("Sign up", () => {
  async function fillRegister(user: ReturnType<typeof userEvent.setup>, repeat = "Dushanbe-2026") {
    await user.type(await screen.findByLabelText("Full name"), "  Rustam   Karimov ");
    await user.type(screen.getByLabelText("Phone number"), "+992 90 123-45-67");
    await user.type(screen.getByLabelText("Password"), "Dushanbe-2026");
    await user.type(screen.getByLabelText("Repeat password"), repeat);
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("sends only documented fields (no repeat field) and continues to 'Create a business'", async () => {
    const user = userEvent.setup();
    const sent: { body?: unknown } = {};
    server.use(
      mock.post(`${API}/auth/register`, async (info) => {
        await captureBody(sent)(info);
        return HttpResponse.json(authResponse({ preferred_language: "en" }), { status: 201 });
      }),
      mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "en" }))),
    );
    const { router } = renderApp(paths.register);

    await fillRegister(user);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.newBusiness);
    });
    expect(sent.body).toEqual({
      phone: PHONE,
      password: "Dushanbe-2026",
      full_name: "Rustam Karimov",
      preferred_language: "en",
    });
    onlyLanguageInStorage();
  });

  it("rejects a mismatched repeat password before calling the backend", async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(
      mock.post(`${API}/auth/register`, () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    renderApp(paths.register);

    await fillRegister(user, "Different-2026");

    expect(await screen.findByText("The passwords do not match.")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("puts PHONE_ALREADY_REGISTERED on the phone field", async () => {
    const user = userEvent.setup();
    server.use(
      mock.post(`${API}/auth/register`, () =>
        apiError(409, "PHONE_ALREADY_REGISTERED", "This phone number already has a FINLEDIQ account.", [
          { field: "phone", message: "This phone number is already registered." },
        ]),
      ),
    );
    renderApp(paths.register);

    await fillRegister(user);

    expect(await screen.findByText("This phone number is already registered.")).toBeInTheDocument();
    expect(screen.getByLabelText("Phone number")).toHaveAttribute("aria-invalid", "true");
    expect(tokenStore.get()).toBeNull();
  });
});

// =============================================================================================== forced change

describe("Set a new password (forced change)", () => {
  function signedInWithTemporaryPassword() {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    let mustChange = true;
    server.use(
      mock.get(`${API}/me`, () =>
        HttpResponse.json(me({ preferred_language: "en", must_change_password: mustChange, businesses: [membership] })),
      ),
    );
    return {
      changed: () => {
        mustChange = false;
      },
    };
  }

  it("sends the temporary and new password only, then opens the business", async () => {
    const user = userEvent.setup();
    const state = signedInWithTemporaryPassword();
    const sent: { body?: unknown } = {};
    server.use(
      mock.post(`${API}/me/change-password`, async (info) => {
        await captureBody(sent)(info);
        state.changed();
        return new HttpResponse(null, { status: 204 });
      }),
      ...overviewHandlers(),
    );
    const { router } = renderApp(paths.businesses);

    await user.type(await screen.findByLabelText("Temporary password"), "Temp-2026x");
    await user.type(screen.getByLabelText("New password"), "My-own-pass-1");
    await user.type(screen.getByLabelText("Repeat new password"), "My-own-pass-1");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.business(BUSINESS_ID));
    });
    expect(sent.body).toEqual({ current_password: "Temp-2026x", new_password: "My-own-pass-1" });
    expect(tokenStore.get()?.refreshToken).toBe("refresh-1"); // backend returns no new tokens
  });

  it("puts INVALID_CURRENT_PASSWORD on the temporary-password field", async () => {
    const user = userEvent.setup();
    signedInWithTemporaryPassword();
    server.use(
      mock.post(`${API}/me/change-password`, () =>
        apiError(422, "INVALID_CURRENT_PASSWORD", "The current password is incorrect.", [
          { field: "current_password", message: "The current password is incorrect." },
        ]),
      ),
    );
    renderApp(paths.setPassword);

    await user.type(await screen.findByLabelText("Temporary password"), "Wrong-temp-1");
    await user.type(screen.getByLabelText("New password"), "My-own-pass-1");
    await user.type(screen.getByLabelText("Repeat new password"), "My-own-pass-1");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("The current password is incorrect.")).toBeInTheDocument();
    expect(screen.getByLabelText("Temporary password")).toHaveAttribute("aria-invalid", "true");
  });

  it("rejects a new password equal to the temporary one or to the phone number", async () => {
    const user = userEvent.setup();
    signedInWithTemporaryPassword();
    renderApp(paths.setPassword);

    await user.type(await screen.findByLabelText("Temporary password"), "Temp-2026x");
    await user.type(screen.getByLabelText("New password"), "Temp-2026x");
    await user.type(screen.getByLabelText("Repeat new password"), "Temp-2026x");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("The new password must be different from the current one.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("New password"));
    await user.clear(screen.getByLabelText("Repeat new password"));
    await user.type(screen.getByLabelText("New password"), "901234567");
    await user.type(screen.getByLabelText("Repeat new password"), "901234567");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("The password must not be your phone number.")).toBeInTheDocument();
  });

  it("can sign out from the set-password screen", async () => {
    const user = userEvent.setup();
    signedInWithTemporaryPassword();
    const sent: { body?: unknown } = {};
    server.use(
      mock.post(`${API}/auth/logout`, async (info) => {
        await captureBody(sent)(info);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = renderApp(paths.setPassword);

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.login);
    });
    expect(sent.body).toEqual({ refresh_token: "refresh-1" });
    expect(tokenStore.get()).toBeNull();
  });
});

// =============================================================================================== my account

describe("My account", () => {
  function signedIn(overrides: Parameters<typeof me>[0] = {}) {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    server.use(mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "en", email: "old@example.tj", ...overrides }))));
  }

  it("PATCHes only changed fields, clears email with null and switches the interface language", async () => {
    const user = userEvent.setup();
    signedIn();
    const sent: { body?: unknown } = {};
    server.use(
      mock.patch(`${API}/me`, async (info) => {
        await captureBody(sent)(info);
        return HttpResponse.json(me({ preferred_language: "ru", email: null }));
      }),
    );
    renderApp(paths.account);

    const profile = within(await screen.findByRole("region", { name: "Profile" }));
    await user.clear(profile.getByLabelText(/Email/));
    await user.selectOptions(profile.getByLabelText("Language"), "ru");
    await user.click(profile.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(sent.body).toEqual({ email: null, preferred_language: "ru" });
    });
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("ru");
    });
    // The interface is Russian now, so the label is the Russian one.
    expect(profile.getByLabelText("Номер телефона")).toHaveAttribute("readonly");
  });

  it("changes the password and keeps the session", async () => {
    const user = userEvent.setup();
    signedIn();
    server.use(mock.post(`${API}/me/change-password`, () => new HttpResponse(null, { status: 204 })));
    renderApp(paths.account);

    const card = within(await screen.findByRole("region", { name: "Change password" }));
    await user.type(card.getByLabelText("Current password"), "Dushanbe-2026");
    await user.type(card.getByLabelText("New password"), "My-own-pass-1");
    await user.type(card.getByLabelText("Repeat new password"), "My-own-pass-1");
    await user.click(card.getByRole("button", { name: "Change password" }));

    expect(await screen.findByText("Password changed. Other devices have been signed out.")).toBeInTheDocument();
    expect(tokenStore.get()).not.toBeNull();
    expect(card.getByLabelText("New password")).toHaveValue("");
  });

  it("sidebar sign-out clears the session even if the server cannot be reached", async () => {
    const user = userEvent.setup();
    signedIn();
    server.use(
      mock.post(`${API}/auth/logout`, async () => {
        await delay(10);
        return HttpResponse.error();
      }),
    );
    const { router } = renderApp(paths.account);

    const sidebar = await screen.findByRole("navigation", { name: "Main navigation" });
    await user.click(within(sidebar).getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.login);
    });
    expect(router.state.location.state).toBeNull(); // no "return to" for the next person
    expect(tokenStore.get()).toBeNull();
  });
});
