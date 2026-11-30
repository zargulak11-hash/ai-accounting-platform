/**
 * Phase F — staff management against the real route tree, API mocked (MSW) in the exact shapes of
 * backend/app/schemas/member.py. Includes the secure-handling rules for temporary passwords.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import type { BusinessResponse, MemberResponse } from "@/lib/api/types";
import { paths } from "@/routes/paths";
import { API, apiError, BUSINESS_ID, business, me, member, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

const OWNER_ID = "3f1d2c4b-8a9e-4c1d-9b2a-1e2f3a4b5c6d";
const SELLER_ID = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";
const MEMBERS_URL = `${API}/businesses/${BUSINESS_ID}/members`;

const ownerRow = member({
  id: "aaaaaaaa-0000-4000-8000-000000000000",
  user_id: OWNER_ID,
  role: "owner",
  full_name: "Rustam Karimov",
  phone: "+992901234567",
  must_change_password: false,
});
const sellerRow = member({ id: SELLER_ID, full_name: "Seller One", phone: "+992930001122", must_change_password: true });

/** Owner session with a stateful members list. */
function ownerSession(businessOverrides: Partial<BusinessResponse> = {}) {
  tokenStore.set(tokensFromPair(tokenPair(1)));
  const state = { members: [ownerRow, sellerRow] as MemberResponse[], listCalls: 0 };
  server.use(
    mock.get(`${API}/me`, () =>
      HttpResponse.json(
        me({
          id: OWNER_ID,
          preferred_language: "en",
          businesses: [
            { business_id: BUSINESS_ID, business_name: "Dilshod Market", business_status: "active", role: "owner", status: "active" },
          ],
        }),
      ),
    ),
    mock.get(`${API}/businesses/${BUSINESS_ID}`, () => HttpResponse.json(business(businessOverrides))),
    mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings())),
    mock.get(MEMBERS_URL, () => {
      state.listCalls += 1;
      return HttpResponse.json({ items: state.members, total: state.members.length });
    }),
  );
  return state;
}

function row(name: string): HTMLElement {
  const cell = screen.getByText(name);
  const tr = cell.closest("tr");
  if (!tr) throw new Error(`No row for ${name}`);
  return tr;
}

/** Every key and value in a Storage area. */
function dumpStorage(storage: Storage): string {
  return Array.from({ length: storage.length }, (_, index) => {
    const key = storage.key(index) ?? "";
    return `${key}=${storage.getItem(key) ?? ""}`;
  }).join("\n");
}

/** No copy of the password anywhere the app persists or caches data. */
function expectNotPersisted(password: string, queryClient: ReturnType<typeof renderApp>["queryClient"], router: ReturnType<typeof renderApp>["router"]) {
  const caches = JSON.stringify({
    queries: queryClient.getQueryCache().getAll().map((q) => q.state),
    mutations: queryClient.getMutationCache().getAll().map((m) => m.state),
  });
  expect(caches).not.toContain(password);
  expect(dumpStorage(window.localStorage)).not.toContain(password);
  expect(dumpStorage(window.sessionStorage)).not.toContain(password);
  expect(router.state.location.pathname + router.state.location.search).not.toContain(password);
  expect(window.location.href).not.toContain(password);
}

// ============================================================================================ list

describe("Staff list", () => {
  it("owner sees name, phone, role, status and the must-change flag; the owner row has no actions", async () => {
    ownerSession();
    renderApp(paths.businessStaff(BUSINESS_ID));

    expect(await screen.findByText("Seller One")).toBeInTheDocument();
    const seller = row("Seller One");
    expect(within(seller).getByText("+992930001122")).toBeInTheDocument();
    expect(within(seller).getByText("Seller")).toBeInTheDocument();
    expect(within(seller).getByText("Active")).toBeInTheDocument();
    expect(within(seller).getByText("Must set a new password")).toBeInTheDocument();
    expect(within(seller).getByRole("button", { name: "Reset password for Seller One" })).toBeInTheDocument();

    const owner = row("Rustam Karimov");
    expect(within(owner).getByText("You")).toBeInTheDocument();
    expect(within(owner).queryByRole("button")).not.toBeInTheDocument();
  });

  it("sellers never see staff data and never request it", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    let membersRequested = false;
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ preferred_language: "en" }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () =>
        HttpResponse.json(business({ my_role: "seller", my_permissions: ["business:read"] })),
      ),
      mock.get(MEMBERS_URL, () => {
        membersRequested = true;
        return apiError(403, "PERMISSION_DENIED");
      }),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
    expect(membersRequested).toBe(false);
  });

  it("deactivated business: list stays readable, all management actions are hidden", async () => {
    ownerSession({ status: "deactivated", deactivated_at: "2026-11-28T09:00:00Z" });
    renderApp(paths.businessStaff(BUSINESS_ID));

    expect(await screen.findByText("Seller One")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add seller" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset password for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deactivate Seller One/ })).not.toBeInTheDocument();
  });
});

// ============================================================================================ add seller

describe("Add seller", () => {
  it("sends only documented fields, shows the typed password once, then discards it everywhere", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    let body: unknown;
    server.use(
      mock.post(MEMBERS_URL, async ({ request }) => {
        body = await request.json();
        const created = member({ id: "bbbbbbbb-0000-4000-8000-000000000000", full_name: "Seller Two", phone: "+992930002233" });
        state.members = [...state.members, created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const { queryClient, router } = renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Add seller" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full name"), "Seller Two");
    await user.type(within(dialog).getByLabelText("Phone number"), "+992 93 000 22 33");
    expect(within(dialog).getByLabelText("Seller's language")).toHaveValue("tg"); // approved default
    await user.type(within(dialog).getByLabelText("Temporary password"), "Temp-2026x");
    const listCallsBefore = state.listCalls;
    await user.click(within(dialog).getByRole("button", { name: "Add seller" }));

    expect(await within(dialog).findByText("This password is shown only now")).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("Temp-2026x")).toBeInTheDocument();
    expect(body).toEqual({
      phone: "+992930002233",
      full_name: "Seller Two",
      temporary_password: "Temp-2026x",
      preferred_language: "tg",
    });
    await waitFor(() => {
      expect(state.listCalls).toBeGreaterThan(listCallsBefore); // staff + Overview data refreshed
    });
    expect(await screen.findByText("Seller Two")).toBeInTheDocument();

    // Copy works and puts exactly the password on the clipboard.
    await user.click(within(dialog).getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe("Temp-2026x");

    expectNotPersisted("Temp-2026x", queryClient, router);
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByDisplayValue("Temp-2026x")).not.toBeInTheDocument();

    // Re-opening starts empty — the previous password is gone.
    await user.click(screen.getByRole("button", { name: "Add seller" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Temporary password")).toHaveValue("");
    expectNotPersisted("Temp-2026x", queryClient, router);
  });

  it("Generate fills a strong password that is exactly what gets sent and shown", async () => {
    const user = userEvent.setup();
    ownerSession();
    let sent = "";
    server.use(
      mock.post(MEMBERS_URL, async ({ request }) => {
        sent = ((await request.json()) as { temporary_password: string }).temporary_password;
        return HttpResponse.json(member({ full_name: "Seller Three" }), { status: 201 });
      }),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Add seller" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full name"), "Seller Three");
    await user.type(within(dialog).getByLabelText("Phone number"), "+992930003344");
    await user.click(within(dialog).getByRole("button", { name: "Generate" }));
    const field = within(dialog).getByLabelText<HTMLInputElement>("Temporary password");
    expect(field.value).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
    expect(field).toHaveAttribute("type", "text"); // revealed after generating
    expect(field).toHaveAttribute("autocomplete", "off");
    const generated = field.value;
    await user.click(within(dialog).getByRole("button", { name: "Add seller" }));

    expect(await within(dialog).findByDisplayValue(generated)).toBeInTheDocument();
    expect(sent).toBe(generated);
  });

  it("applies the policy with the SELLER's phone before sending", async () => {
    const user = userEvent.setup();
    ownerSession();
    let called = false;
    server.use(
      mock.post(MEMBERS_URL, () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Add seller" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full name"), "Seller Four");
    await user.type(within(dialog).getByLabelText("Phone number"), "+992930004455");
    await user.type(within(dialog).getByLabelText("Temporary password"), "930004455");
    await user.click(within(dialog).getByRole("button", { name: "Add seller" }));

    expect(await within(dialog).findByText("The password must not be your phone number.")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("PHONE_ALREADY_REGISTERED and WEAK_PASSWORD land on their fields", async () => {
    const user = userEvent.setup();
    ownerSession();
    let attempt = 0;
    server.use(
      mock.post(MEMBERS_URL, () => {
        attempt += 1;
        return attempt === 1
          ? apiError(409, "PHONE_ALREADY_REGISTERED", "This phone number already has a FINLEDIQ account.", [
              { field: "phone", message: "This phone number is already registered." },
            ])
          : apiError(422, "WEAK_PASSWORD", "The password is too simple.", [
              { field: "temporary_password", message: "The password is too simple." },
            ]);
      }),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Add seller" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full name"), "Seller Five");
    await user.type(within(dialog).getByLabelText("Phone number"), "+992930005566");
    await user.type(within(dialog).getByLabelText("Temporary password"), "Temp-2026x");
    await user.click(within(dialog).getByRole("button", { name: "Add seller" }));
    expect(await within(dialog).findByText("This phone number is already registered.")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Add seller" }));
    expect(await within(dialog).findByText("The password is too simple.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Temporary password")).toHaveAttribute("aria-invalid", "true");
  });
});

// ============================================================================================ status

describe("Activate / deactivate", () => {
  it("explains the session effect (incl. other businesses), PATCHes the status and updates the row", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    let body: unknown;
    server.use(
      mock.patch(`${MEMBERS_URL}/${SELLER_ID}`, async ({ request }) => {
        body = await request.json();
        const status = (body as { status: "active" | "deactivated" }).status;
        state.members = state.members.map((m) => (m.id === SELLER_ID ? { ...m, status } : m));
        return HttpResponse.json(state.members.find((m) => m.id === SELLER_ID));
      }),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Deactivate Seller One" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("signed out on all devices");
    expect(dialog).toHaveTextContent("also belongs to another business, their sessions there may continue");
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => {
      expect(within(row("Seller One")).getByText("Deactivated")).toBeInTheDocument();
    });
    expect(body).toEqual({ status: "deactivated" });

    await user.click(screen.getByRole("button", { name: "Activate Seller One" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Activate" }));
    await waitFor(() => {
      expect(within(row("Seller One")).getByText("Active")).toBeInTheDocument();
    });
    expect(body).toEqual({ status: "active" });
  });

  it("shows OWNER_MEMBER_IMMUTABLE from the backend", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.patch(`${MEMBERS_URL}/${SELLER_ID}`, () =>
        apiError(409, "OWNER_MEMBER_IMMUTABLE", "The owner's access cannot be changed here."),
      ),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Deactivate Seller One" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));
    expect(await within(dialog).findByText(/The owner's access cannot be changed here/)).toBeInTheDocument();
  });
});

// ============================================================================================ reset

describe("Reset seller password", () => {
  it("sends only temporary_password, shows it once and marks the seller 'must set a new password'", async () => {
    const user = userEvent.setup();
    const state = ownerSession();
    state.members = state.members.map((m) => (m.id === SELLER_ID ? { ...m, must_change_password: false } : m));
    let body: unknown;
    server.use(
      mock.post(`${MEMBERS_URL}/${SELLER_ID}/reset-password`, async ({ request }) => {
        body = await request.json();
        state.members = state.members.map((m) => (m.id === SELLER_ID ? { ...m, must_change_password: true } : m));
        return HttpResponse.json(state.members.find((m) => m.id === SELLER_ID));
      }),
    );
    const { queryClient, router } = renderApp(paths.businessStaff(BUSINESS_ID));

    expect(await screen.findByText("Seller One")).toBeInTheDocument();
    expect(within(row("Seller One")).getByText("Own password")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset password for Seller One" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("signed out on all devices");
    await user.type(within(dialog).getByLabelText("Temporary password"), "New-temp-77");
    await user.click(within(dialog).getByRole("button", { name: "Reset password" }));

    expect(await within(dialog).findByDisplayValue("New-temp-77")).toBeInTheDocument();
    expect(body).toEqual({ temporary_password: "New-temp-77" });
    await waitFor(() => {
      expect(within(row("Seller One")).getByText("Must set a new password")).toBeInTheDocument();
    });
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expectNotPersisted("New-temp-77", queryClient, router);
  });

  it("explains MEMBER_HAS_OTHER_BUSINESSES", async () => {
    const user = userEvent.setup();
    ownerSession();
    server.use(
      mock.post(`${MEMBERS_URL}/${SELLER_ID}/reset-password`, () =>
        apiError(409, "MEMBER_HAS_OTHER_BUSINESSES", "This person also works in another business."),
      ),
    );
    renderApp(paths.businessStaff(BUSINESS_ID));

    await user.click(await screen.findByRole("button", { name: "Reset password for Seller One" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Temporary password"), "New-temp-77");
    await user.click(within(dialog).getByRole("button", { name: "Reset password" }));

    expect(
      await within(dialog).findByText(
        "This person also works in another business, so their password cannot be reset from here.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/They can still sign in with their current password/)).toBeInTheDocument();
  });
});
