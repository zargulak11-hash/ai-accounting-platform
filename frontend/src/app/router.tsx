import type { ComponentType } from "react";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router";

import { AppShell } from "@/components/layout/AppShell";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { NotFoundState } from "@/components/layout/StatusStates";
import { BusinessGate } from "@/routes/BusinessGate";
import { HomeGate } from "@/routes/HomeGate";
import {
  HomeRedirect,
  RequireAuth,
  RequireGuest,
  RequirePasswordChangePending,
  RequirePasswordSet,
} from "@/routes/guards";
import { paths } from "@/routes/paths";
import { RequirePermission } from "@/routes/RequirePermission";
import { RouteErrorPage } from "@/routes/RouteErrorPage";

import { RootLayout } from "./RootLayout";

/**
 * Route-level code splitting: every page is loaded on first visit (its own chunk). Guards and layouts
 * stay in the main bundle because they are small and needed on every navigation.
 */
function lazyPage<K extends string, M extends Record<K, ComponentType>>(
  load: () => Promise<M>,
  exportName: K,
): Pick<RouteObject, "lazy"> {
  return {
    lazy: async () => {
      const module = await load();
      return { Component: module[exportName] };
    },
  };
}

const pages = {
  login: lazyPage(() => import("@/features/auth/pages/LoginPage"), "LoginPage"),
  register: lazyPage(() => import("@/features/auth/pages/RegisterPage"), "RegisterPage"),
  setPassword: lazyPage(() => import("@/features/auth/pages/SetPasswordPage"), "SetPasswordPage"),
  account: lazyPage(() => import("@/features/account/pages/AccountPage"), "AccountPage"),
  businesses: lazyPage(() => import("@/features/business/pages/BusinessPickerPage"), "BusinessPickerPage"),
  newBusiness: lazyPage(() => import("@/features/business/pages/CreateBusinessPage"), "CreateBusinessPage"),
  overview: lazyPage(() => import("@/features/business/pages/OverviewPage"), "OverviewPage"),
  profile: lazyPage(() => import("@/features/business/pages/ProfilePage"), "ProfilePage"),
  settings: lazyPage(() => import("@/features/business/pages/SettingsPage"), "SettingsPage"),
  staff: lazyPage(() => import("@/features/members/pages/StaffPage"), "StaffPage"),
  products: lazyPage(() => import("@/features/products/pages/ProductsPage"), "ProductsPage"),
  newProduct: lazyPage(() => import("@/features/products/pages/ProductCreatePage"), "ProductCreatePage"),
  product: lazyPage(() => import("@/features/products/pages/ProductDetailPage"), "ProductDetailPage"),
  editProduct: lazyPage(() => import("@/features/products/pages/ProductEditPage"), "ProductEditPage"),
  categories: lazyPage(() => import("@/features/categories/pages/CategoriesPage"), "CategoriesPage"),
};

/**
 * DEV ONLY: /__design visual comparison pages. `import.meta.env.DEV` is replaced by `false` in production
 * builds, so this branch (and the lazily imported modules) is removed from the bundle.
 */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: "__design/account",
        ...lazyPage(() => import("@/dev/ScreenPreviews"), "AccountScreenPreview"),
      },
      {
        path: "__design/set-password",
        ...lazyPage(() => import("@/dev/ScreenPreviews"), "SetPasswordScreenPreview"),
        children: [{ index: true, ...pages.setPassword }],
      },
      {
        path: "__design/businesses",
        ...lazyPage(() => import("@/dev/ScreenPreviews"), "BusinessListScreenPreview"),
      },
      {
        path: "__design/businesses/new",
        ...lazyPage(() => import("@/dev/ScreenPreviews"), "CreateBusinessScreenPreview"),
      },
      {
        path: "__design/business/*",
        ...lazyPage(() => import("@/dev/ScreenPreviews"), "BusinessScreenPreview"),
        children: [
          { index: true, ...pages.overview },
          { path: "profile", ...pages.profile },
          { path: "settings", ...pages.settings },
          { path: "staff", ...pages.staff },
          { path: "staff-add", ...lazyPage(() => import("@/dev/ScreenPreviews"), "StaffAddPreview") },
          { path: "staff-reveal", ...lazyPage(() => import("@/dev/ScreenPreviews"), "StaffRevealPreview") },
          // Module 02 with the sample catalog
          { path: "products", ...pages.products },
          { path: "products/new", ...pages.newProduct },
          { path: "products/:productId", ...pages.product },
          { path: "products/:productId/edit", ...pages.editProduct },
          { path: "categories", ...pages.categories },
        ],
      },
      {
        path: "__design/*",
        ...lazyPage(() => import("@/dev/DesignPreview"), "DesignPreview"),
      },
    ]
  : [];

/**
 * FINLEDIQ is a mobile-first product: the accounting app is the Android application, and this website only
 * presents it. The website's own sign-in, sign-up, business and accounting pages are therefore switched off:
 * their addresses lead to the download section of the landing page (`/#download`). Their code (auth, businesses,
 * members, Module 02 products / categories / units) is kept unchanged and still covered by its tests through
 * `webAppRoutes` below; nothing of it is reachable in the website.
 */

/** Where every switched-off web-app address leads: the landing page's Android download section. */
const toDownload = <Navigate to={{ pathname: paths.home, hash: "download" }} replace />;

/** Addresses of the switched-off web app (each also covers its sub-pages). */
const WEB_APP_PATHS = ["login", "register", "set-password", "businesses/*", "account/*", "b/*"] as const;

/** The website as served: the public landing page at "/", web-app addresses redirected to `/#download`. */
export const mobileOnlyRoutes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: "/", element: <HomeGate publicOnly /> },
      ...WEB_APP_PATHS.map((path): RouteObject => ({ path, element: toDownload })),
      ...devRoutes,
      {
        path: "*",
        element: (
          <main className="px-4 py-16">
            <NotFoundState />
          </main>
        ),
      },
    ],
  },
];

/**
 * The full web-app route tree, unchanged. Not served (the website uses `mobileOnlyRoutes`); kept so the existing
 * web-app code and its tests stay intact.
 */
export const webAppRoutes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        // "/": the public website for visitors; signed-in users get the unchanged start-page redirect.
        path: "/",
        element: <HomeGate />,
        children: [{ element: <RequirePasswordSet />, children: [{ index: true, element: <HomeRedirect /> }] }],
      },
      {
        element: <RequireGuest />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: "login", ...pages.login },
              { path: "register", ...pages.register },
            ],
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <RequirePasswordChangePending />,
            children: [{ element: <AuthLayout />, children: [{ path: "set-password", ...pages.setPassword }] }],
          },
          {
            element: <RequirePasswordSet />,
            children: [
              {
                element: <AppShell />,
                children: [
                  { path: "businesses", ...pages.businesses },
                  { path: "businesses/new", ...pages.newBusiness },
                  { path: "account", ...pages.account },
                ],
              },
              {
                path: "b/:businessId",
                element: <BusinessGate />,
                children: [
                  { index: true, ...pages.overview },
                  { path: "profile", ...pages.profile },
                  { path: "settings", ...pages.settings },
                  {
                    element: <RequirePermission permission="member:read" />,
                    children: [{ path: "staff", ...pages.staff }],
                  },
                  {
                    // Module 02: owners and sellers read the catalog; writes need product:manage.
                    element: <RequirePermission permission="product:read" />,
                    children: [
                      { path: "products", ...pages.products },
                      {
                        element: <RequirePermission permission="product:manage" />,
                        children: [
                          { path: "products/new", ...pages.newProduct },
                          { path: "products/:productId/edit", ...pages.editProduct },
                        ],
                      },
                      { path: "products/:productId", ...pages.product },
                      { path: "categories", ...pages.categories },
                    ],
                  },
                  { path: "*", element: <NotFoundState /> },
                ],
              },
            ],
          },
        ],
      },
      ...devRoutes,
      {
        path: "*",
        element: (
          <main className="px-4 py-16">
            <NotFoundState />
          </main>
        ),
      },
    ],
  },
];

/**
 * The routes the website serves: the full web app (Module 01 Desktop restored) — the public landing page at "/" for
 * visitors, sign-in / sign-up and the business pages for users. `mobileOnlyRoutes` (landing page only) is kept,
 * unserved, so it can be switched back on.
 */
export const routes: RouteObject[] = webAppRoutes;

export function createAppRouter() {
  return createBrowserRouter(routes);
}
