/**
 * Phase E — business list, create, profile, settings, deactivate/restore, read-only mode.
 * Real route tree + providers; API mocked (MSW) with the exact shapes of backend/app/schemas/business.py.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import type { BusinessResponse, BusinessSettingsResponse, BusinessSummary } from "@/lib/api/types";
import { paths } from "@/routes/paths";
import { API, apiError, BUSINESS_ID, business, me, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

const ownerMembership = {
  business_id: BUSINESS_ID,
  business_name: "Dilshod Market",
  business_status: "active" as const,
  role: "owner" as const,
  status: "active" as const,
};

function summary(overrides: Partial<BusinessSummary> = {}): BusinessSummary {
  return {
    id: BUSINESS_ID,
    name: "Dilshod Market",
    city: "Dushanbe",
    logo_url: null,
    base_currency: "TJS",
    status: "active",
    my_role: "owner",
    created_at: "2026-11-26T10:05:00Z",
    updated_at: "2026-11-26T10:05:00Z",
    ...overrides,
  };
}

/** Signed-in owner with a stateful business/settings "server" and request counters. */
function ownerSession(initial: Partial<BusinessResponse> = {}, initialSettings: Partial<BusinessSettingsResponse> = {}) {
  tokenStore.set(tokensFromPair(tokenPair(1)));
  const state = {
    business: business({ version: 3, ...initial }),
    settings: settings({ version: 2, ...initialSettings }),
    meCalls: 0,
    businessCalls: 0,
  };
  server.use(
    mock.get(`${API}/me`, () => {
      state.meCalls += 1;
      return HttpResponse.json(
        me({
          preferred_language: "en",
          businesses: [{ ...ownerMembership, business_name: state.business.name, business_status: state.business.status }],
        }),
      );
    }),
    mock.get(`${API}/businesses/${BUSINESS_ID}`, () => {
      state.businessCalls += 1;
      return HttpResponse.json(state.business);
    }),
    mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(state.settings)),
    mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () => HttpResponse.json({ items: [], total: 0 })),
    mock.get(`${API}/businesses`, () => HttpResponse.json({ items: [summary()], page: 1, page_size: 12, total: 1 })),
  );
  return state;
}

function sellerSession(initial: Partial<BusinessResponse> = {}) {
  const state = ownerSession({ my_role: "seller", my_permissions: ["business:read"], ...initial });
  return state;
}

async function json(request: Request): Promise<unknown> {
  return request.json();
}

// ====================================================================================== business list

describe("Business list / picker", () => {
  it("requests the documented defaults and shows role, status and currency", async () => {
    ownerSession();
    const seen: URLSearchParams[] = [];
    server.use(
      mock.get(`${API}/businesses`, ({ request }) => {
        seen.push(new URL(request.url).searchParams);
        return HttpResponse.json({
          items: [summary(), summary({ id: "b2", name: "Khujand Shop", my_role: "seller", status: "deactivated" })],
          page: 1,
          page_size: 12,
          total: 2,
        });
      }),
    );
    renderApp(paths.businesses);

    const card = (await screen.findByText("Khujand Shop")).closest("a");
    expect(card).toHaveAttribute("href", paths.business("b2"));
    expect(within(card as HTMLElement).getByText("Seller")).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText("Deactivated")).toBeInTheDocument();
    const params = Object.fromEntries(seen[0] ?? []);
    expect(params).toEqual({ page: "1", page_size: "12", status: "active", sort: "-created_at" });
  });

  it("sends search, status filter, sort and page to the backend", async () => {
    const user = userEvent.setup();
    ownerSession();
    const seen: Record<string, string>[] = [];
    server.use(
      mock.get(`${API}/businesses`, ({ request }) => {
        seen.push(Object.fromEntries(new URL(request.url).searchParams));
        return HttpResponse.json({ items: [summary()], page: 1, page_size: 12, total: 30 });
      }),
    );
    renderApp(paths.businesses);

    await user.type(await screen.findByRole("searchbox"), "dil");
    await waitFor(() => {
      expect(seen.at(-1)).toMatchObject({ q: "dil", page: "1" });
    });
    await user.click(screen.getByRole("button", { name: "Deactivated" }));
    await waitFor(() => {
      expect(seen.at(-1)).toMatchObject({ q: "dil", status: "deactivated" });
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "name");
    await waitFor(() => {
      expect(seen.at(-1)).toMatchObject({ sort: "name" });
    });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(seen.at(-1)).toMatchObject({ page: "2" });
    });
  });

  it("shows the create call-to-action when there are no businesses, and revoked memberships from /me", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    server.use(
      mock.get(`${API}/me`, () =>
        HttpResponse.json(
          me({
            preferred_language: "en",
            businesses: [{ ...ownerMembership, business_name: "Old Shop", role: "seller", status: "deactivated" }],
          }),
        ),
      ),
      mock.get(`${API}/businesses`, () => HttpResponse.json({ items: [], page: 1, page_size: 12, total: 0 })),
    );
    renderApp(paths.businesses);

    expect(await screen.findByText("No businesses yet")).toBeInTheDocument();
    expect(await screen.findByText(/Your access to Old Shop has been deactivated/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Create business/ }).length).toBeGreaterThan(0);
  });
});

// ====================================================================================== create

describe("Create business", () => {
  it("sends only the name + documented defaults, then opens the new business and refreshes /me", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    let body: unknown;
    server.use(
      mock.post(`${API}/businesses`, async ({ request }) => {
        body = await json(request);
        return HttpResponse.json(state.business, { status: 201 });
      }),
    );
    const { router } = renderApp(paths.newBusiness);

    await user.type(await screen.findByLabelText("Business name"), "  Dilshod   Market ");
    const meBefore = state.meCalls;
    await user.click(screen.getByRole("button", { name: "Create business" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.business(BUSINESS_ID));
    });
    expect(body).toEqual({
      name: "Dilshod Market",
      country_code: "TJ",
      base_currency: "TJS",
      timezone: "Asia/Dushanbe",
      language: "tg",
      date_format: "DD.MM.YYYY",
    });
    await waitFor(() => {
      expect(state.meCalls).toBeGreaterThan(meBefore);
    });
  });

  it("opens 'More details' and marks the field for DUPLICATE_BUSINESS", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.post(`${API}/businesses`, () =>
        apiError(409, "DUPLICATE_BUSINESS", "A business with this tax identification number is already registered.", [
          { field: "tax_identification_number", message: "This tax identification number is already in use in this country." },
        ]),
      ),
    );
    renderApp(paths.newBusiness);

    await user.type(await screen.findByLabelText("Business name"), "Dilshod Market");
    await user.click(screen.getByRole("button", { name: "More details" }));
    await user.type(screen.getByLabelText(/Tax identification number/), "510012345");
    await user.click(screen.getByRole("button", { name: "More details" })); // collapse again
    await user.click(screen.getByRole("button", { name: "Create business" }));

    expect(await screen.findByText("This tax identification number is already in use in this country.")).toBeVisible();
    expect(screen.getByRole("button", { name: "More details" })).toHaveAttribute("aria-expanded", "true");
  });

  it("validates like the backend before sending", async () => {
    const user = userEvent.setup();
    ownerSession();
    let called = false;
    server.use(
      mock.post(`${API}/businesses`, () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    renderApp(paths.newBusiness);

    await user.type(await screen.findByLabelText("Business name"), "D");
    await user.click(screen.getByRole("button", { name: "More details" }));
    await user.type(screen.getByLabelText(/Business phone/), "12-ab");
    await user.click(screen.getByRole("button", { name: "Create business" }));

    expect(await screen.findByText("The business name must be between 2 and 200 characters.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid phone number, for example +992 90 123 45 67.")).toBeInTheDocument();
    expect(called).toBe(false);
  });
});

// ====================================================================================== profile

describe("Business profile", () => {
  it("owner: PATCHes only changed fields with the BUSINESS version; cleared fields become null", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    let body: unknown;
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}`, async ({ request }) => {
        body = await json(request);
        state.business = { ...state.business, city: "Khujand", phone: null, version: 4 };
        return HttpResponse.json(state.business);
      }),
    );
    renderApp(paths.businessProfile(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    await user.clear(screen.getByLabelText(/City/));
    await user.type(screen.getByLabelText(/City/), "Khujand");
    await user.clear(screen.getByLabelText(/Business phone/));
    const meBefore = state.meCalls;
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Business profile saved.")).toBeInTheDocument();
    expect(body).toEqual({ city: "Khujand", phone: null, version: 3 });
    const contacts = screen.getByRole("region", { name: "Contacts" });
    expect(within(contacts).getByText("Khujand")).toBeInTheDocument();
    await waitFor(() => {
      expect(state.meCalls).toBeGreaterThan(meBefore); // /me (business names) refreshed
    });
  });

  it("VERSION_CONFLICT: explains and reloads the latest data into the form", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}`, () => {
        state.business = { ...state.business, name: "Renamed Elsewhere", version: 4 };
        return apiError(409, "VERSION_CONFLICT", "This information was changed by someone else. Reload and try again.");
      }),
    );
    renderApp(paths.businessProfile(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    await user.type(screen.getByLabelText(/City/), "x");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("This information was changed by someone else. Reload and try again.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Business name")).toHaveValue("Renamed Elsewhere");
    });
  });

  it("seller: read-only view, no edit button", async () => {
    sellerSession();
    renderApp(paths.businessProfile(BUSINESS_ID));

    expect(await screen.findByText("Only the business owner can change the profile.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
    expect(screen.getByText("510012345")).toBeInTheDocument();
  });

  it("BUSINESS_DEACTIVATED during save: reloads, closes the editor and shows the read-only banner", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}`, () => {
        state.business = { ...state.business, status: "deactivated", deactivated_at: "2026-11-28T09:00:00Z" };
        return apiError(409, "BUSINESS_DEACTIVATED", "This business is deactivated and cannot be changed.");
      }),
    );
    renderApp(paths.businessProfile(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    await user.type(screen.getByLabelText(/City/), "x");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("This business is deactivated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
  });
});

// ====================================================================================== settings

describe("Business settings", () => {
  it("owner: PATCHes the changed setting with the SETTINGS version and refreshes the business", async () => {
    const user = userEvent.setup();
    const state = ownerSession({ version: 7 }, { version: 2 });
    let body: unknown;
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}/settings`, async ({ request }) => {
        body = await json(request);
        state.settings = { ...state.settings, base_currency: "USD", version: 3 };
        state.business = { ...state.business, base_currency: "USD" };
        return HttpResponse.json(state.settings);
      }),
    );
    renderApp(paths.businessSettings(BUSINESS_ID));

    await user.selectOptions(await screen.findByLabelText("Base currency"), "USD");
    const businessCallsBefore = state.businessCalls;
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Settings saved.")).toBeInTheDocument();
    expect(body).toEqual({ base_currency: "USD", version: 2 }); // settings version, not the business version 7
    await waitFor(() => {
      expect(state.businessCalls).toBeGreaterThan(businessCallsBefore);
    });
  });

  it("BASE_CURRENCY_LOCKED (Module 02: the business has products) is shown on the currency field", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}/settings`, () =>
        apiError(409, "BASE_CURRENCY_LOCKED", "Locked.", [
          { field: "base_currency", message: "The base currency cannot be changed once the business has products." },
        ]),
      ),
    );
    renderApp(paths.businessSettings(BUSINESS_ID));

    await user.selectOptions(await screen.findByLabelText("Base currency"), "USD");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("The base currency cannot be changed once the business has products."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Base currency")).toHaveAttribute("aria-invalid", "true");
  });

  it("settings VERSION_CONFLICT shows the reload message", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.patch(`${API}/businesses/${BUSINESS_ID}/settings`, () =>
        apiError(409, "VERSION_CONFLICT", "This information was changed by someone else. Reload and try again."),
      ),
    );
    renderApp(paths.businessSettings(BUSINESS_ID));

    await user.selectOptions(await screen.findByLabelText("Date format"), "YYYY-MM-DD");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("seller: read-only settings, no danger zone", async () => {
    sellerSession();
    renderApp(paths.businessSettings(BUSINESS_ID));

    expect(await screen.findByText("Only the business owner can change the settings.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate business" })).not.toBeInTheDocument();
  });

  it("deactivate (type the name) → read-only banner → restore", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    let confirmName: string | null = null;
    server.use(
      mock.delete(`${API}/businesses/${BUSINESS_ID}`, ({ request }) => {
        confirmName = new URL(request.url).searchParams.get("confirm_name");
        state.business = { ...state.business, status: "deactivated", deactivated_at: "2026-11-28T09:00:00Z", version: 4 };
        return new HttpResponse(null, { status: 204 });
      }),
      mock.post(`${API}/businesses/${BUSINESS_ID}/restore`, () => {
        state.business = { ...state.business, status: "active", deactivated_at: null, version: 5 };
        return HttpResponse.json(state.business);
      }),
    );
    renderApp(paths.businessSettings(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Deactivate business" }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Deactivate business" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Type the business name to confirm"), "dilshod  market");
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(await screen.findByText("This business is deactivated")).toBeInTheDocument();
    expect(confirmName).toBe("dilshod  market");
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument(); // read-only now

    await user.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => {
      expect(screen.queryByText("This business is deactivated")).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("CONFIRMATION_MISMATCH from the server is shown on the confirmation field", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.delete(`${API}/businesses/${BUSINESS_ID}`, () =>
        apiError(422, "CONFIRMATION_MISMATCH", "To deactivate the business, type its name exactly as shown.", [
          { field: "confirm_name", message: "Does not match the business name." },
        ]),
      ),
    );
    renderApp(paths.businessSettings(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Deactivate business" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Type the business name to confirm"), "Dilshod Market");
    await user.click(within(dialog).getByRole("button", { name: "Deactivate business" }));

    expect(await within(dialog).findByText("Does not match the business name.")).toBeInTheDocument();
  });
});

// ====================================================================================== read-only

describe("Deactivated business (read-only)", () => {
  it("shows the banner on every page and hides all write actions", async () => {
    ownerSession({ status: "deactivated", deactivated_at: "2026-11-28T09:00:00Z" });
    renderApp(paths.business(BUSINESS_ID));

    expect(await screen.findByText("This business is deactivated")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add seller/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("sellers see the banner without a restore button", async () => {
    sellerSession({ status: "deactivated", deactivated_at: "2026-11-28T09:00:00Z" });
    renderApp(paths.businessProfile(BUSINESS_ID));

    expect(await screen.findByText("This business is deactivated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore" })).not.toBeInTheDocument();
  });
});
