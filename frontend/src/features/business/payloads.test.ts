import { describe, expect, it } from "vitest";

import { business, settings } from "@/test/fixtures";

import { createPayload, profileFormValues, settingsPayload, updatePayload } from "./payloads";
import { confirmationMatches, isAcceptableUrl } from "./schemas";

describe("business payloads (documented fields only)", () => {
  it("create: optional fields only when filled", () => {
    expect(
      createPayload({
        ...profileFormValues(business({ legal_name: null, tax_identification_number: null, city: null })),
        name: "Shop",
        email: "",
        website: "",
        phone: "",
        address: "",
        registration_number: "",
        logo_url: "",
        base_currency: "TJS",
        timezone: "Asia/Dushanbe",
        language: "tg",
        date_format: "DD.MM.YYYY",
      }),
    ).toEqual({
      name: "Shop",
      country_code: "TJ",
      base_currency: "TJS",
      timezone: "Asia/Dushanbe",
      language: "tg",
      date_format: "DD.MM.YYYY",
    });
  });

  it("update: null when nothing changed; email compared case-insensitively", () => {
    const stored = business({ email: "shop@example.tj", version: 9 });
    expect(updatePayload(stored, { ...profileFormValues(stored), email: "Shop@Example.TJ" })).toBeNull();
  });

  it("update: changed + cleared fields and the business version", () => {
    const stored = business({ version: 9 });
    expect(updatePayload(stored, { ...profileFormValues(stored), name: "New", address: "" })).toEqual({
      name: "New",
      address: null,
      version: 9,
    });
  });

  it("settings: changed values + the settings version", () => {
    const stored = settings({ version: 4 });
    expect(settingsPayload(stored, { base_currency: "TJS", timezone: "UTC", language: "tg", date_format: "DD.MM.YYYY" })).toEqual(
      { timezone: "UTC", version: 4 },
    );
    expect(
      settingsPayload(stored, { base_currency: "TJS", timezone: "Asia/Dushanbe", language: "tg", date_format: "DD.MM.YYYY" }),
    ).toBeNull();
  });
});

describe("backend-mirroring rules", () => {
  it("deactivation confirmation ignores case and extra spaces", () => {
    expect(confirmationMatches("  dilshod   MARKET ", "Dilshod Market")).toBe(true);
    expect(confirmationMatches("Dilshod", "Dilshod Market")).toBe(false);
    expect(confirmationMatches("", "")).toBe(false);
  });

  it("web addresses: scheme optional, http(s) only", () => {
    expect(isAcceptableUrl("example.tj")).toBe(true);
    expect(isAcceptableUrl("https://example.tj/path")).toBe(true);
    expect(isAcceptableUrl("ftp://example.tj")).toBe(false);
    expect(isAcceptableUrl("javascript:alert(1)")).toBe(false);
  });
});
