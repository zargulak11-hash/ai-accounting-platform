import type { ComponentType } from "react";
import { createBrowserRouter, type RouteObject } from "react-router";

import { AppShell } from "@/components/layout/AppShell";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { NotFoundState } from "@/components/layout/StatusStates";
import { BusinessGate } from "@/routes/BusinessGate";
import {
  HomeRedirect,
  RequireAuth,
  RequireGuest,
  RequirePasswordChangePending,
  RequirePasswordSet,
} from "@/routes/guards";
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
        ],
      },
      {
        path: "__design/*",
        ...lazyPage(() => import("@/dev/DesignPreview"), "DesignPreview"),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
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
              { index: true, element: <HomeRedirect /> },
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

export function createAppRouter() {
  return createBrowserRouter(routes);
}
