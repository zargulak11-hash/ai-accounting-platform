import { screen, within } from "@testing-library/react";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import { paths } from "@/routes/paths";
import { API, BUSINESS_ID, business, me, member, settings, tokenPair } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

const membership = {
  business_id: BUSINESS_ID,
  business_name: "Dilshod Market",
  business_status: "active" as const,
  role: "owner" as const,
  status: "active" as const,
};

function statCard(label: string): HTMLElement {
  const labelElement = screen.getByText(label, { selector: "p" });
  const card = labelElement.closest("section");
  if (!card) throw new Error(`No card for ${label}`);
  return card;
}

describe("Business overview (Module 01 data only)", () => {
  it("owner: shows real staff counts, settings and the business identity", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ businesses: [membership] }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () => HttpResponse.json(business())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings({ date_format: "YYYY-MM-DD" }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () =>
        HttpResponse.json({
          items: [
            member({ id: "m0", role: "owner", full_name: "Rustam Karimov", must_change_password: false }),
            member({ id: "m1", full_name: "Seller One" }),
            member({ id: "m2", full_name: "Seller Two", status: "deactivated" }),
          ],
          total: 3,
        }),
      ),
    );

    renderApp(paths.business(BUSINESS_ID));

    expect(await screen.findByText("Seller Two")).toBeInTheDocument();
    expect(within(statCard("Staff")).getByText("3")).toBeInTheDocument();
    expect(within(statCard("Staff")).getByText("2 active")).toBeInTheDocument();
    expect(within(statCard("Active sellers")).getByText("1")).toBeInTheDocument();
    expect(within(statCard("Active sellers")).getByText("1 deactivated")).toBeInTheDocument();
    expect(within(statCard("Time zone")).getByText("Date format YYYY-MM-DD")).toBeInTheDocument();
    expect(screen.getByText("510012345")).toBeInTheDocument(); // tax id from the business
    expect(screen.getByRole("link", { name: /Add seller/ })).toHaveAttribute("href", paths.businessStaff(BUSINESS_ID));
  });

  it("seller: never requests the staff list and shows role-appropriate cards", async () => {
    tokenStore.set(tokensFromPair(tokenPair(1)));
    let membersRequested = false;
    server.use(
      mock.get(`${API}/me`, () => HttpResponse.json(me({ businesses: [{ ...membership, role: "seller" }] }))),
      mock.get(`${API}/businesses/${BUSINESS_ID}`, () =>
        HttpResponse.json(business({ my_role: "seller", my_permissions: ["business:read"] })),
      ),
      mock.get(`${API}/businesses/${BUSINESS_ID}/settings`, () => HttpResponse.json(settings())),
      mock.get(`${API}/businesses/${BUSINESS_ID}/members`, () => {
        membersRequested = true;
        return HttpResponse.json({ items: [], total: 0 });
      }),
    );

    renderApp(paths.business(BUSINESS_ID));

    expect(await screen.findByText("Your role")).toBeInTheDocument();
    expect(await screen.findByText("Asia/Dushanbe", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add seller/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(membersRequested).toBe(false);
  });
});
