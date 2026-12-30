/**
 * Module 02 — products against the real route tree, API mocked (MSW) in the exact shapes of
 * backend/app/schemas/product.py (origin/zarina b96a5a6).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import type { ProductCreateRequest, ProductResponse, ProductUpdateRequest } from "@/lib/api/types";
import { paths } from "@/routes/paths";
import { B, catalogSession } from "@/test/catalog-session";
import { apiError, BARCODE_ID, BUSINESS_ID, category, CATEGORY_ID, product, PRODUCT_ID } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

/** Testing Library normalizes the no-break space before the currency to a plain space. */
const money = (amount: string) => `${amount} TJS`;

/** The desktop table (the mobile card list renders the same products; jsdom applies no media queries). */
async function productTable() {
  return within(await screen.findByRole("table"));
}

// ============================================================================================ list

describe("Products list", () => {
  it("owner sees the catalogue with prices, purchase price, unit label, category and status; sidebar has Products and Categories", async () => {
    catalogSession();
    renderApp(paths.products(BUSINESS_ID));

    const table = await productTable();
    expect(await table.findByText("Sparkling water 0.5 L")).toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "Purchase price" })).toBeInTheDocument();
    expect(table.getByText(money("7.00"))).toBeInTheDocument();
    expect(table.getByText(money("5.20"))).toBeInTheDocument();
    expect(table.getByText("SKU WATER-05")).toBeInTheDocument();
    expect(await table.findByText("pcs")).toBeInTheDocument();
    expect(table.getByText("Drinks")).toBeInTheDocument();
    expect(table.getByText("Active")).toBeInTheDocument();

    const nav = screen.getAllByRole("navigation", { name: "Main navigation" })[0];
    if (!nav) throw new Error("no nav");
    expect(within(nav).getByRole("link", { name: "Products" })).toHaveAttribute("href", paths.products(BUSINESS_ID));
    expect(within(nav).getByRole("link", { name: "Categories" })).toHaveAttribute("href", paths.categories(BUSINESS_ID));
    expect(screen.getAllByRole("link", { name: "New product" }).length).toBeGreaterThan(0);
  });

  it("seller: no purchase price column, no create action — and a purchase price is never rendered or cached", async () => {
    // Defence in depth: even if a response carried a purchase price for a seller, it must not reach the UI or cache.
    catalogSession({ role: "seller", products: [product({ purchase_price: "5.20" })] });
    const { queryClient } = renderApp(paths.products(BUSINESS_ID));

    const table = await productTable();
    expect(await table.findByText("Sparkling water 0.5 L")).toBeInTheDocument();
    expect(table.queryByRole("columnheader", { name: "Purchase price" })).not.toBeInTheDocument();
    expect(screen.queryByText(money("5.20"))).not.toBeInTheDocument();
    expect(screen.queryByText(/Purchase price/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New product" })).not.toBeInTheDocument();
    const cached = JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data));
    expect(cached).toContain("Sparkling water");
    expect(cached).not.toContain("5.20");
  });

  it("sends search, status, category, barcode and sort filters to the backend and resets to page 1", async () => {
    const state = catalogSession();
    const user = userEvent.setup();
    renderApp(`${paths.products(BUSINESS_ID)}?page=2`);
    await productTable();

    await user.type(screen.getByRole("searchbox", { name: "Search by name, SKU or barcode" }), "water");
    await waitFor(() => {
      expect(state.listQueries.at(-1)?.get("q")).toBe("water");
    });
    expect(state.listQueries.at(-1)?.get("page")).toBe("1");

    await user.click(screen.getByRole("button", { name: "Deactivated" }));
    await waitFor(() => {
      expect(state.listQueries.at(-1)?.get("status")).toBe("deactivated");
    });

    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "No category");
    await waitFor(() => {
      expect(state.listQueries.at(-1)?.get("category_id")).toBe("none");
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Barcodes" }), "Without barcode");
    await waitFor(() => {
      expect(state.listQueries.at(-1)?.get("has_barcode")).toBe("false");
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "Price: high to low");
    await waitFor(() => {
      expect(state.listQueries.at(-1)?.get("sort")).toBe("-selling_price");
    });
    expect(state.listQueries.at(-1)?.get("page_size")).toBe("25");
  });

  it("empty shop: owner is invited to add the first product, seller sees plain text", async () => {
    catalogSession({ products: [] });
    renderApp(paths.products(BUSINESS_ID));
    expect(await screen.findByText("No products yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add your first product" })).toHaveAttribute("href", paths.newProduct(BUSINESS_ID));
  });

  it("empty shop for a seller has no create action", async () => {
    catalogSession({ role: "seller", products: [] });
    renderApp(paths.products(BUSINESS_ID));
    expect(await screen.findByText("The business owner has not added any products yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add your first product" })).not.toBeInTheDocument();
  });

  it("filters with no results offer to clear the filters", async () => {
    catalogSession({ products: [product()] });
    const user = userEvent.setup();
    renderApp(`${paths.products(BUSINESS_ID)}?status=deactivated`);
    expect(await screen.findByText("No products match")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findAllByText("Sparkling water 0.5 L")).not.toHaveLength(0);
  });

  it("marks a product whose category is deactivated (status from the category list)", async () => {
    catalogSession({ categories: [category({ status: "deactivated", deactivated_at: "2026-12-02T00:00:00Z" })] });
    renderApp(paths.products(BUSINESS_ID));
    const table = await productTable();
    expect(await table.findByText("Deactivated category")).toBeInTheDocument();
  });

  it("shows a load error with retry", async () => {
    catalogSession();
    server.use(mock.get(`${B}/products`, () => apiError(500, "INTERNAL_ERROR")));
    renderApp(paths.products(BUSINESS_ID));
    expect(await screen.findByText(/Something went wrong on our side/)).toBeInTheDocument();
    expect(screen.getByText("Request ID: req-123")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("a deactivated business: owner reads but has no write actions", async () => {
    catalogSession({ businessOverrides: { status: "deactivated", deactivated_at: "2026-12-03T00:00:00Z" } });
    renderApp(paths.products(BUSINESS_ID));
    expect(await screen.findAllByText("Sparkling water 0.5 L")).not.toHaveLength(0);
    expect(screen.queryByRole("link", { name: "New product" })).not.toBeInTheDocument();
  });

  it("renders a mobile card list (separate from the desktop table) so 375 px needs no sideways scroll", async () => {
    catalogSession();
    renderApp(paths.products(BUSINESS_ID));
    const table = await screen.findByRole("table");
    expect(table.closest("section")).toHaveClass("hidden", "md:block");
    const cardLink = screen.getAllByRole("link", { name: /Sparkling water 0\.5 L/ }).find((link) => link.closest("ul"));
    expect(cardLink?.closest("ul")).toHaveClass("md:hidden");
    expect(cardLink).toHaveAttribute("href", paths.product(BUSINESS_ID, PRODUCT_ID));
  });
});

// ============================================================================================ lookup

describe("Barcode lookup", () => {
  it("finds a deactivated product and says so clearly", async () => {
    catalogSession();
    let asked = "";
    server.use(
      mock.get(`${B}/products/lookup`, ({ request }) => {
        asked = new URL(request.url).searchParams.get("barcode") ?? "";
        return HttpResponse.json(product({ status: "deactivated", deactivated_at: "2026-12-02T00:00:00Z" }));
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.products(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Barcode" }), "  A/B?1%  {Enter}");

    expect(await screen.findByText("Found by barcode A/B?1%")).toBeInTheDocument();
    expect(asked).toBe("A/B?1%");
    expect(screen.getByText("This product is deactivated and cannot be sold.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open product" })).toHaveAttribute("href", paths.product(BUSINESS_ID, PRODUCT_ID));
  });

  it("unknown barcode: the owner can create a product with it", async () => {
    catalogSession();
    server.use(mock.get(`${B}/products/lookup`, () => apiError(404, "BARCODE_NOT_FOUND")));
    const user = userEvent.setup();
    const { router } = renderApp(paths.products(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Barcode" }), "4870009999999{Enter}");

    expect(await screen.findByText("No product in this business has the barcode 4870009999999.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Create product with this barcode" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.newProduct(BUSINESS_ID).split("?")[0]);
    });
    expect(await screen.findByRole("textbox", { name: "Barcode 1" })).toHaveValue("4870009999999");
  });

  it("unknown barcode: a seller gets no create action", async () => {
    catalogSession({ role: "seller" });
    server.use(mock.get(`${B}/products/lookup`, () => apiError(404, "BARCODE_NOT_FOUND")));
    const user = userEvent.setup();
    renderApp(paths.products(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Barcode" }), "123{Enter}");
    expect(await screen.findByText("No product in this business has the barcode 123.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create product with this barcode" })).not.toBeInTheDocument();
  });

  it("an invalid code is rejected before any request", async () => {
    catalogSession();
    let called = false;
    server.use(
      mock.get(`${B}/products/lookup`, () => {
        called = true;
        return HttpResponse.json(product());
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.products(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Barcode" }), "12 34{Enter}");
    expect(await screen.findByText("A barcode has 1 to 64 Latin letters, digits or symbols and no spaces.")).toBeInTheDocument();
    expect(called).toBe(false);
  });
});

// ============================================================================================ create

describe("Create product", () => {
  it("submits decimal strings exactly (comma accepted, never a number) and opens the new product", async () => {
    const state = catalogSession();
    let body: ProductCreateRequest | null = null;
    server.use(
      mock.post(`${B}/products`, async ({ request }) => {
        body = (await request.json()) as ProductCreateRequest;
        const created = product({
          id: "11111111-2222-4333-8444-555555555555",
          name: "Rice 1 kg",
          sku: null,
          unit: "kg",
          selling_price: "12345678901234.56",
          purchase_price: "0.1255",
          barcodes: [],
        });
        state.products.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(paths.newProduct(BUSINESS_ID));

    await user.type(await screen.findByRole("textbox", { name: "Product name" }), "  Rice   1 kg ");
    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit" }), "kg");
    await user.selectOptions(screen.getByRole("combobox", { name: /Category/ }), "Drinks");
    await user.type(screen.getByRole("textbox", { name: "Selling price" }), "12345678901234,56");
    await user.type(screen.getByRole("textbox", { name: /Purchase price/ }), "0.1255");
    await user.click(screen.getByRole("button", { name: "Add barcode" }));
    await user.type(screen.getByRole("textbox", { name: "Barcode 1" }), "4870001112223");
    await user.click(screen.getByRole("button", { name: "Create product" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.product(BUSINESS_ID, "11111111-2222-4333-8444-555555555555"));
    });
    expect(body).toEqual({
      name: "Rice 1 kg",
      unit: "kg",
      category_id: CATEGORY_ID,
      selling_price: "12345678901234.56",
      purchase_price: "0.1255",
      barcodes: ["4870001112223"],
    });
    expect(await screen.findByText("Rice 1 kg was created.")).toBeInTheDocument();
  });

  it("validates on the client (required name, price precision) without calling the API", async () => {
    catalogSession();
    let called = false;
    server.use(
      mock.post(`${B}/products`, () => {
        called = true;
        return HttpResponse.json(product(), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.newProduct(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Selling price" }), "7.555");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByText("This field is required.")).toBeInTheDocument();
    expect(screen.getByText("Use at most 2 decimal places.")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("shows duplicate SKU and duplicate barcode errors on their fields", async () => {
    catalogSession();
    server.use(
      mock.post(`${B}/products`, () =>
        apiError(409, "DUPLICATE_SKU", "SKU already used.", [{ field: "sku", message: "This SKU is already used." }]),
      ),
    );
    const user = userEvent.setup();
    renderApp(paths.newProduct(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Product name" }), "Water");
    await user.type(screen.getByRole("textbox", { name: /SKU/ }), "water-05");
    await user.type(screen.getByRole("textbox", { name: "Selling price" }), "7");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    expect(
      await screen.findByText("This SKU is already used in this business (possibly by a deactivated product)."),
    ).toBeInTheDocument();

    server.use(
      mock.post(`${B}/products`, () =>
        apiError(409, "DUPLICATE_BARCODE", 'Barcode 1 is already used by the product "Cola".', [
          { field: "barcodes", message: "This barcode is already used in your shop." },
        ]),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Add barcode" }));
    await user.type(screen.getByRole("textbox", { name: "Barcode 1" }), "1");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    expect(
      await screen.findByText("This barcode is already used in this business (possibly by a deactivated product)."),
    ).toBeInTheDocument();
  });

  it("maps a backend error on one barcode row (barcodes.1) to that row", async () => {
    catalogSession();
    server.use(
      mock.post(`${B}/products`, () =>
        apiError(422, "VALIDATION_ERROR", "Some information is missing or invalid.", [
          { field: "barcodes.1", message: "A barcode has 1 to 64 letters, digits or symbols and no spaces." },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderApp(paths.newProduct(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Product name" }), "Water");
    await user.type(screen.getByRole("textbox", { name: "Selling price" }), "7");
    await user.click(screen.getByRole("button", { name: "Add barcode" }));
    await user.type(screen.getByRole("textbox", { name: "Barcode 1" }), "111");
    await user.click(screen.getByRole("button", { name: "Add barcode" }));
    await user.type(screen.getByRole("textbox", { name: "Barcode 2" }), "222");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    const row2 = screen.getByRole("textbox", { name: "Barcode 2" });
    await waitFor(() => {
      expect(row2).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getByRole("textbox", { name: "Barcode 1" })).not.toHaveAttribute("aria-invalid");
  });

  it("sellers cannot open the create page", async () => {
    catalogSession({ role: "seller" });
    renderApp(paths.newProduct(BUSINESS_ID));
    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
  });

  it("a 403 from the backend is shown, not swallowed", async () => {
    catalogSession();
    server.use(mock.post(`${B}/products`, () => apiError(403, "PERMISSION_DENIED")));
    const user = userEvent.setup();
    renderApp(paths.newProduct(BUSINESS_ID));
    await user.type(await screen.findByRole("textbox", { name: "Product name" }), "Water");
    await user.type(screen.getByRole("textbox", { name: "Selling price" }), "7");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    expect(await screen.findByText("You do not have permission to perform this action.")).toBeInTheDocument();
  });
});

// ============================================================================================ edit

describe("Edit product", () => {
  it("sends only the changed fields plus version, with prices as strings", async () => {
    const state = catalogSession({ products: [product({ version: 3 })] });
    let body: ProductUpdateRequest | null = null;
    server.use(
      mock.patch(`${B}/products/${PRODUCT_ID}`, async ({ request }) => {
        body = (await request.json()) as ProductUpdateRequest;
        const saved = product({ version: 4, selling_price: "7.50", sku: null });
        state.products = [saved];
        return HttpResponse.json(saved);
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    const price = await screen.findByRole("textbox", { name: "Selling price" });
    await user.clear(price);
    await user.type(price, "7.50");
    await user.clear(screen.getByRole("textbox", { name: /SKU/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(paths.product(BUSINESS_ID, PRODUCT_ID));
    });
    expect(body).toEqual({ selling_price: "7.50", sku: null, version: 3 });
    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
  });

  it("does not call the API when nothing changed", async () => {
    catalogSession();
    let called = false;
    server.use(
      mock.patch(`${B}/products/${PRODUCT_ID}`, () => {
        called = true;
        return HttpResponse.json(product());
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    const price = await screen.findByRole("textbox", { name: "Selling price" });
    await user.clear(price);
    await user.type(price, "7"); // "7" equals "7.00"
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("There are no changes to save.")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("version conflict: warns, never overwrites, and Reload loads the newer product", async () => {
    const state = catalogSession({ products: [product({ version: 1 })] });
    server.use(mock.patch(`${B}/products/${PRODUCT_ID}`, () => apiError(409, "VERSION_CONFLICT")));
    const user = userEvent.setup();
    renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    const name = await screen.findByRole("textbox", { name: "Product name" });
    await user.clear(name);
    await user.type(name, "My local name");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("This information was changed by someone else. Reload and try again.")).toBeInTheDocument();

    state.products = [product({ version: 2, name: "Changed elsewhere" })];
    await user.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Product name" })).toHaveValue("Changed elsewhere");
    });
    expect(screen.queryByText("This information was changed by someone else. Reload and try again.")).not.toBeInTheDocument();
  });

  it("keeps a deactivated current category selectable and explains it", async () => {
    catalogSession({ categories: [category({ status: "deactivated" }), category({ id: "22222222-3333-4444-8555-666666666666", name: "Snacks" })] });
    renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    const select = await screen.findByRole("combobox", { name: /Category/ });
    await waitFor(() => {
      expect(within(select).getByRole("option", { name: "Drinks (deactivated)" })).toBeInTheDocument();
    });
    expect(select).toHaveValue(CATEGORY_ID);
    expect(screen.getByText(/This category is deactivated\. The product can keep it/)).toBeInTheDocument();
  });

  it("a whole-request error (field: request) goes to the form-level alert", async () => {
    catalogSession();
    server.use(
      mock.patch(`${B}/products/${PRODUCT_ID}`, () =>
        apiError(422, "VALIDATION_ERROR", "Some information is missing or invalid.", [
          { field: "request", message: "name cannot be empty." },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    const name = await screen.findByRole("textbox", { name: "Product name" });
    await user.clear(name);
    await user.type(name, "New name");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Some information is missing or invalid.")).toBeInTheDocument();
  });

  it("the edit form has no barcode list (barcodes are managed on the product page)", async () => {
    catalogSession();
    renderApp(paths.editProduct(BUSINESS_ID, PRODUCT_ID));
    await screen.findByRole("textbox", { name: "Product name" });
    expect(screen.queryByRole("button", { name: "Add barcode" })).not.toBeInTheDocument();
  });
});

// ============================================================================================ details

describe("Product details", () => {
  it("owner sees everything and can deactivate after confirming", async () => {
    const state = catalogSession();
    let deactivated = false;
    server.use(
      mock.post(`${B}/products/${PRODUCT_ID}/deactivate`, async ({ request }) => {
        deactivated = true;
        expect(await request.text()).toBe("");
        const saved = product({ status: "deactivated", deactivated_at: "2026-12-05T10:00:00Z", version: 2 });
        state.products = [saved];
        return HttpResponse.json(saved);
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));

    expect(await screen.findByRole("heading", { level: 1, name: "Sparkling water 0.5 L" })).toBeInTheDocument();
    expect(screen.getByText(money("7.00"))).toBeInTheDocument();
    expect(screen.getByText(money("5.20"))).toBeInTheDocument();
    expect(screen.getByText("4870000000011")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", paths.editProduct(BUSINESS_ID, PRODUCT_ID));

    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    const dialog = await screen.findByRole("dialog", { name: "Deactivate “Sparkling water 0.5 L”?" });
    expect(deactivated).toBe(false);
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    expect(await screen.findByText("Sparkling water 0.5 L was deactivated.")).toBeInTheDocument();
    expect(deactivated).toBe(true);
    expect(await screen.findByText(/This product is deactivated: it is hidden/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("restore: someone else already restored it → the current state is shown", async () => {
    const state = catalogSession({ products: [product({ status: "deactivated", deactivated_at: "2026-12-05T10:00:00Z" })] });
    server.use(
      mock.post(`${B}/products/${PRODUCT_ID}/restore`, () => {
        state.products = [product({ version: 3 })];
        return apiError(409, "PRODUCT_NOT_DEACTIVATED");
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    await user.click(await screen.findByRole("button", { name: "Restore" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Someone else already changed this. The current state is shown.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Deactivate" })).toBeInTheDocument();
  });

  it("seller: read-only, no purchase price, no barcode controls", async () => {
    catalogSession({ role: "seller", products: [product({ purchase_price: null })] });
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    expect(await screen.findByRole("heading", { level: 1, name: "Sparkling water 0.5 L" })).toBeInTheDocument();
    expect(screen.queryByText("Purchase price")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove barcode 4870000000011" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "New barcode" })).not.toBeInTheDocument();
  });

  it("unknown product → Product not found with a way back", async () => {
    catalogSession({ products: [] });
    renderApp(paths.product(BUSINESS_ID, "99999999-9999-4999-8999-999999999999"));
    expect(await screen.findByText("Product not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All products" })).toHaveAttribute("href", paths.products(BUSINESS_ID));
  });
});

// ============================================================================================ barcodes

describe("Barcode management", () => {
  it("adds a barcode (trimmed) and shows the product returned by the backend", async () => {
    const state = catalogSession();
    let body: unknown = null;
    server.use(
      mock.post(`${B}/products/${PRODUCT_ID}/barcodes`, async ({ request }) => {
        body = await request.json();
        const saved = product({
          version: 2,
          barcodes: [...product().barcodes, { id: "b2b2b2b2-0000-4000-8000-000000000002", barcode: "ABC-1", created_at: "2026-12-05T10:00:00Z" }],
        });
        state.products = [saved];
        return HttpResponse.json(saved, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    await user.type(await screen.findByRole("textbox", { name: "New barcode" }), "  ABC-1 ");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("Barcode ABC-1 was added.")).toBeInTheDocument();
    expect(body).toEqual({ barcode: "ABC-1" });
    expect(screen.getByText("2 of 10")).toBeInTheDocument();
  });

  it("duplicate barcode → message on the field", async () => {
    catalogSession();
    server.use(
      mock.post(`${B}/products/${PRODUCT_ID}/barcodes`, () =>
        apiError(409, "DUPLICATE_BARCODE", "Barcode is already used.", [{ field: "barcode", message: "Used." }]),
      ),
    );
    const user = userEvent.setup();
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    await user.type(await screen.findByRole("textbox", { name: "New barcode" }), "4870000000011");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(
      await screen.findByText("This barcode is already used in this business (possibly by a deactivated product)."),
    ).toBeInTheDocument();
  });

  it("removes a barcode by its id after confirming", async () => {
    const state = catalogSession();
    let removedPath = "";
    server.use(
      mock.delete(`${B}/products/${PRODUCT_ID}/barcodes/:barcodeId`, ({ params }) => {
        removedPath = String(params.barcodeId);
        const saved = product({ version: 2, barcodes: [] });
        state.products = [saved];
        return HttpResponse.json(saved);
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    await user.click(await screen.findByRole("button", { name: "Remove barcode 4870000000011" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove barcode 4870000000011?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("Barcode 4870000000011 was removed.")).toBeInTheDocument();
    expect(removedPath).toBe(BARCODE_ID);
    expect(await screen.findByText(/No barcodes yet/)).toBeInTheDocument();
  });

  it("at 10 barcodes the add field is replaced by the limit message", async () => {
    const ten: ProductResponse["barcodes"] = Array.from({ length: 10 }, (_, i) => ({
      id: `b0000000-0000-4000-8000-00000000000${String(i)}`,
      barcode: `code-${String(i)}`,
      created_at: "2026-12-01T09:00:00Z",
    }));
    catalogSession({ products: [product({ barcodes: ten })] });
    renderApp(paths.product(BUSINESS_ID, PRODUCT_ID));
    expect(await screen.findByText("This product already has the maximum of 10 barcodes.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "New barcode" })).not.toBeInTheDocument();
  });
});
