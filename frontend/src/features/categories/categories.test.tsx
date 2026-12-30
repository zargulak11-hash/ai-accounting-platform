/**
 * Module 02 — product categories against the real route tree, API mocked (MSW) in the exact shapes of
 * backend/app/schemas/product.py (origin/zarina b96a5a6).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as mock, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import type { CategoryUpdateRequest } from "@/lib/api/types";
import { paths } from "@/routes/paths";
import { B, catalogSession } from "@/test/catalog-session";
import { apiError, BUSINESS_ID, category, CATEGORY_ID } from "@/test/fixtures";
import { server } from "@/test/msw-server";
import { renderApp } from "@/test/render-app";

const SNACKS_ID = "22222222-3333-4444-8555-666666666666";

function row(name: string): HTMLElement {
  const tr = screen.getByText(name).closest("tr");
  if (!tr) throw new Error(`No row for ${name}`);
  return tr;
}

describe("Categories", () => {
  it("owner sees name, active product count, status and actions", async () => {
    catalogSession({ categories: [category({ product_count: 42 })] });
    renderApp(paths.categories(BUSINESS_ID));
    expect(await screen.findByText("Drinks")).toBeInTheDocument();
    const drinks = row("Drinks");
    expect(within(drinks).getByText("42")).toBeInTheDocument();
    expect(within(drinks).getAllByText("Active").length).toBeGreaterThan(0);
    expect(within(drinks).getByRole("button", { name: "Rename Drinks" })).toBeInTheDocument();
    expect(within(drinks).getByRole("button", { name: "Deactivate Drinks" })).toBeInTheDocument();
  });

  it("seller sees the list read-only", async () => {
    catalogSession({ role: "seller" });
    renderApp(paths.categories(BUSINESS_ID));
    expect(await screen.findByText("Drinks")).toBeInTheDocument();
    expect(screen.getByText("Only the business owner can change categories.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New category" })).not.toBeInTheDocument();
    expect(within(row("Drinks")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("status filter asks the backend for deactivated categories", async () => {
    catalogSession({ categories: [category(), category({ id: SNACKS_ID, name: "Snacks", status: "deactivated" })] });
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    expect(await screen.findByText("Drinks")).toBeInTheDocument();
    expect(screen.queryByText("Snacks")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Deactivated" }));
    expect(await screen.findByText("Snacks")).toBeInTheDocument();
    expect(screen.queryByText("Drinks")).not.toBeInTheDocument();
    expect(within(row("Snacks")).getByRole("button", { name: "Restore Snacks" })).toBeInTheDocument();
  });

  it("empty state invites the owner to create a category", async () => {
    catalogSession({ categories: [] });
    renderApp(paths.categories(BUSINESS_ID));
    expect(await screen.findByText("No categories yet")).toBeInTheDocument();
    expect(screen.getByText("Create categories to group your products.")).toBeInTheDocument();
  });

  it("creates a category (name normalized client-side) and refreshes the list", async () => {
    const state = catalogSession({ categories: [] });
    let body: unknown = null;
    server.use(
      mock.post(`${B}/product-categories`, async ({ request }) => {
        body = await request.json();
        const created = category({ id: SNACKS_ID, name: "Soft drinks", product_count: 0 });
        state.categories.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    // The empty state repeats the header's "New category" button.
    const [newCategory] = await screen.findAllByRole("button", { name: "New category" });
    if (!newCategory) throw new Error("no New category button");
    await user.click(newCategory);
    const dialog = await screen.findByRole("dialog", { name: "New category" });
    await user.type(within(dialog).getByRole("textbox", { name: "Category name" }), "  Soft   drinks ");
    await user.click(within(dialog).getByRole("button", { name: "Create category" }));

    expect(await screen.findByText("Category “Soft drinks” was created.")).toBeInTheDocument();
    expect(body).toEqual({ name: "Soft drinks" });
    expect(await screen.findByRole("cell", { name: /Soft drinks/ })).toBeInTheDocument();
  });

  it("duplicate name (any case) → message on the name field", async () => {
    catalogSession();
    server.use(
      mock.post(`${B}/product-categories`, () =>
        apiError(409, "DUPLICATE_CATEGORY", "Exists.", [{ field: "name", message: "A category with this name exists." }]),
      ),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "New category" }));
    const dialog = await screen.findByRole("dialog", { name: "New category" });
    await user.type(within(dialog).getByRole("textbox", { name: "Category name" }), "drinks");
    await user.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(
      await within(dialog).findByText(
        "A category with this name already exists (possibly deactivated). Restore it or choose another name.",
      ),
    ).toBeInTheDocument();
  });

  it("validates the case-folded length (ß counts as two) before calling the API", async () => {
    catalogSession();
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "New category" }));
    const dialog = await screen.findByRole("dialog", { name: "New category" });
    await user.type(within(dialog).getByRole("textbox", { name: "Category name" }), "ß".repeat(51));
    await user.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(await within(dialog).findByText(/some letters, such as “ß”, count as two/)).toBeInTheDocument();
  });

  it("renames with the displayed version", async () => {
    const state = catalogSession({ categories: [category({ version: 5 })] });
    let body: CategoryUpdateRequest | null = null;
    server.use(
      mock.patch(`${B}/product-categories/${CATEGORY_ID}`, async ({ request }) => {
        body = (await request.json()) as CategoryUpdateRequest;
        const saved = category({ name: "Beverages", version: 6 });
        state.categories = [saved];
        return HttpResponse.json(saved);
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "Rename Drinks" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename “Drinks”" });
    const input = within(dialog).getByRole("textbox", { name: "Category name" });
    expect(input).toHaveValue("Drinks");
    await user.clear(input);
    await user.type(input, "Beverages");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("Category renamed to “Beverages”.")).toBeInTheDocument();
    expect(body).toEqual({ name: "Beverages", version: 5 });
  });

  it("rename version conflict: keeps the typed name, Reload picks up the newer version", async () => {
    const state = catalogSession({ categories: [category({ version: 1 })] });
    const versions: (number | undefined)[] = [];
    server.use(
      mock.patch(`${B}/product-categories/${CATEGORY_ID}`, async ({ request }) => {
        const body = (await request.json()) as CategoryUpdateRequest;
        versions.push(body.version);
        if (body.version === 1) return apiError(409, "VERSION_CONFLICT");
        return HttpResponse.json(category({ name: body.name, version: 3 }));
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "Rename Drinks" }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByRole("textbox", { name: "Category name" });
    await user.clear(input);
    await user.type(input, "Cold drinks");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));
    expect(
      await within(dialog).findByText("This information was changed by someone else. Reload and try again."),
    ).toBeInTheDocument();

    state.categories = [category({ name: "Drinks!", version: 2 })];
    await user.click(within(dialog).getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(within(dialog).queryByText(/changed by someone else/)).not.toBeInTheDocument();
    });
    expect(input).toHaveValue("Cold drinks");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Category renamed to “Cold drinks”.")).toBeInTheDocument();
    expect(versions).toEqual([1, 2]);
  });

  it("deactivates after confirming, and restores", async () => {
    const state = catalogSession();
    const calls: string[] = [];
    server.use(
      mock.post(`${B}/product-categories/${CATEGORY_ID}/deactivate`, () => {
        calls.push("deactivate");
        const saved = category({ status: "deactivated", deactivated_at: "2026-12-05T10:00:00Z", version: 2 });
        state.categories = [saved];
        return HttpResponse.json(saved);
      }),
      mock.post(`${B}/product-categories/${CATEGORY_ID}/restore`, () => {
        calls.push("restore");
        const saved = category({ version: 3 });
        state.categories = [saved];
        return HttpResponse.json(saved);
      }),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "Deactivate Drinks" }));
    const confirm = await screen.findByRole("dialog", { name: "Deactivate “Drinks”?" });
    expect(within(confirm).getByText(/Products keep this category/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole("button", { name: "Deactivate" }));
    expect(await screen.findByText("Category “Drinks” was deactivated.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    await user.click(await screen.findByRole("button", { name: "Restore Drinks" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Restore “Drinks”?" })).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Category “Drinks” was restored.")).toBeInTheDocument();
    expect(calls).toEqual(["deactivate", "restore"]);
  });

  it("deactivating an already deactivated category refreshes the list instead of failing", async () => {
    catalogSession();
    server.use(
      mock.post(`${B}/product-categories/${CATEGORY_ID}/deactivate`, () => apiError(409, "CATEGORY_ALREADY_DEACTIVATED")),
    );
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "Deactivate Drinks" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Deactivate" }));
    expect(await screen.findByText("Someone else already changed this. The current state is shown.")).toBeInTheDocument();
  });

  it("business deactivated meanwhile → the error is shown", async () => {
    catalogSession();
    server.use(mock.post(`${B}/product-categories/${CATEGORY_ID}/deactivate`, () => apiError(409, "BUSINESS_DEACTIVATED")));
    const user = userEvent.setup();
    renderApp(paths.categories(BUSINESS_ID));
    await user.click(await screen.findByRole("button", { name: "Deactivate Drinks" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Deactivate" }));
    expect(
      await screen.findByText("This business is deactivated and cannot be changed. Restore it first."),
    ).toBeInTheDocument();
  });
});
