/**
 * Module 02 test session: a signed-in owner or seller of BUSINESS_ID with a stateful, MSW-mocked catalogue
 * (shapes of backend/app/schemas/product.py, origin/zarina b96a5a6). Tests add write handlers (and capture bodies) themselves.
 */
import { http as mock, HttpResponse } from "msw";

import { tokenStore } from "@/lib/api";
import { tokensFromPair } from "@/lib/api/token-store";
import type { BusinessResponse, CategoryResponse, ProductResponse } from "@/lib/api/types";

import {
  API,
  BUSINESS_ID,
  business,
  category,
  me,
  OWNER_PERMISSIONS,
  product,
  productPage,
  SELLER_PERMISSIONS,
  settings,
  tokenPair,
  unitList,
} from "./fixtures";
import { server } from "./msw-server";

export const B = `${API}/businesses/${BUSINESS_ID}`;

export interface CatalogState {
  products: ProductResponse[];
  categories: CategoryResponse[];
  /** Query strings of GET /products, in order. */
  listQueries: URLSearchParams[];
}

export function catalogSession({
  role = "owner",
  businessOverrides = {},
  products = [product()],
  categories = [category()],
}: {
  role?: "owner" | "seller";
  businessOverrides?: Partial<BusinessResponse>;
  products?: ProductResponse[];
  categories?: CategoryResponse[];
} = {}): CatalogState {
  tokenStore.set(tokensFromPair(tokenPair(1)));
  const state: CatalogState = { products: [...products], categories: [...categories], listQueries: [] };
  server.use(
    mock.get(`${API}/me`, () =>
      HttpResponse.json(
        me({
          preferred_language: "en",
          businesses: [{ business_id: BUSINESS_ID, business_name: "Dilshod Market", business_status: "active", role, status: "active" }],
        }),
      ),
    ),
    mock.get(B, () =>
      HttpResponse.json(
        business({
          my_role: role,
          my_permissions: role === "owner" ? OWNER_PERMISSIONS : SELLER_PERMISSIONS,
          ...businessOverrides,
        }),
      ),
    ),
    mock.get(`${B}/settings`, () => HttpResponse.json(settings())),
    mock.get(`${API}/product-units`, () => HttpResponse.json(unitList())),
    mock.get(`${B}/product-categories`, ({ request }) => {
      const status = new URL(request.url).searchParams.get("status") ?? "active";
      const items = state.categories.filter((c) => status === "all" || c.status === status);
      return HttpResponse.json({ items, total: items.length });
    }),
    mock.get(`${B}/products`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      state.listQueries.push(query);
      const status = query.get("status") ?? "active";
      const items = state.products.filter((p) => status === "all" || p.status === status);
      return HttpResponse.json(productPage(items));
    }),
    mock.get(`${B}/products/:productId`, ({ params }) => {
      const found = state.products.find((p) => p.id === params.productId);
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json(
            { error: { code: "NOT_FOUND", message: "Product not found.", details: [], request_id: "req-404" } },
            { status: 404 },
          );
    }),
  );
  return state;
}
