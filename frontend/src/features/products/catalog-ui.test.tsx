/**
 * Module 02 — cross-cutting UI guarantees: the four FINLEDIQ themes and the three languages.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { unitLabel } from "@/features/product-units/api";
import { en } from "@/lib/i18n/messages/en";
import { ru } from "@/lib/i18n/messages/ru";
import { tg } from "@/lib/i18n/messages/tg";
import { DEVICE_THEME_KEY, THEMES, userThemeKey } from "@/lib/theme/theme";
import { paths } from "@/routes/paths";
import { catalogSession } from "@/test/catalog-session";
import { BUSINESS_ID, me, unitList } from "@/test/fixtures";
import { renderApp } from "@/test/render-app";

/** Source of every Module 02 UI file (and the shared pieces added for it). */
const moduleSources = {
  ...import.meta.glob<string>(["../products/**/*.tsx", "../categories/**/*.tsx", "!**/*.test.tsx"], {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  ...import.meta.glob<string>(
    ["../../components/ui/{Textarea,SegmentedFilter,Pagination}.tsx"],
    { query: "?raw", import: "default", eager: true },
  ),
};

const MODULE_02_KEY = /^(nav\.(products|categories)|page\.(products|productNew|productEdit|categories)\.|products\.|catalog\.|lookup\.|product\.|barcodes\.|categories\.|validation\.(productName|description|sku|barcode|barcodes|amount|categoryName)|errors\.(BARCODE_NOT_FOUND|DUPLICATE_BARCODE|DUPLICATE_SKU|DUPLICATE_CATEGORY|PRODUCT_|CATEGORY_|TOO_MANY_BARCODES|BASE_CURRENCY_LOCKED))/;

afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe("four themes", () => {
  it("Module 02 UI uses only the shared theme tokens (no fixed colours, no theme-specific code)", () => {
    const files = Object.entries(moduleSources);
    expect(files.length).toBeGreaterThanOrEqual(12);
    const forbidden = [
      /#[0-9a-fA-F]{3,8}\b/, // hex colours
      /\brgba?\(/, // rgb() colours
      /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:white|black)\b/,
      /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d/,
      /data-theme|notebook|champagne/i, // no per-theme branches: the themes switch tokens globally
    ];
    for (const [file, source] of files) {
      for (const pattern of forbidden) expect(source, `${file} matches ${String(pattern)}`).not.toMatch(pattern);
    }
  });

  it.each(THEMES)("the products page renders under the %s theme", async (theme) => {
    // The signed-in user's own choice (per-user key) is what the app applies after sign-in.
    window.localStorage.setItem(DEVICE_THEME_KEY, theme);
    window.localStorage.setItem(userThemeKey(me().id), theme);
    catalogSession();
    renderApp(paths.products(BUSINESS_ID));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe(theme);
  });
});

describe("three languages", () => {
  it("every Module 02 text has Tajik and Russian translations with the same placeholders", () => {
    const keys = Object.keys(en).filter((key) => MODULE_02_KEY.test(key));
    expect(keys.length).toBeGreaterThan(150);
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const catalog of [tg, ru] as const) {
      for (const key of keys) {
        const text = (catalog as Record<string, string | undefined>)[key];
        expect(text, key).toBeDefined();
        expect(placeholders(text ?? ""), key).toEqual(placeholders(en[key as keyof typeof en]));
      }
    }
  });

  it("unit labels come from the API in the interface language", () => {
    const units = unitList().items;
    expect(unitLabel(units, "pcs", "tg")).toBe("дона");
    expect(unitLabel(units, "pcs", "ru")).toBe("шт");
    expect(unitLabel(units, "box", "en")).toBe("box");
    expect(unitLabel(undefined, "kg", "tg")).toBe("kg"); // before the list loads: the code
  });

  it("switching to Tajik translates the products page, navigation and unit labels", async () => {
    catalogSession();
    const user = userEvent.setup();
    renderApp(paths.products(BUSINESS_ID));
    await screen.findByRole("table");
    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "tg");

    expect(await screen.findByRole("heading", { level: 1, name: "Молҳо" })).toBeInTheDocument();
    const nav = screen.getAllByRole("navigation")[0];
    if (!nav) throw new Error("no nav");
    expect(within(nav).getByRole("link", { name: "Категорияҳо" })).toBeInTheDocument();
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("columnheader", { name: "Нархи фурӯш" })).toBeInTheDocument();
    await waitFor(() => {
      expect(table.getByText("дона")).toBeInTheDocument();
    });
  });
});
