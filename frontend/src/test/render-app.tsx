import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";

import { mobileOnlyRoutes, routes, webAppRoutes } from "@/app/router";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";

/**
 * Renders the web-app route tree (`webAppRoutes`: switched off in the website, kept with its tests) at `path`,
 * with the real providers, in English. Use `renderWebsite` for the website as it is served.
 */
export function renderApp(path: string) {
  return renderTree(webAppRoutes, path);
}

/** Renders the served website (`routes`: landing page at "/" plus the full web app) at `path`. */
export function renderWebsite(path: string) {
  return renderTree(routes, path);
}

/** Renders the kept, unserved landing-only tree (`mobileOnlyRoutes`: web-app addresses → `/#download`) at `path`. */
export function renderLandingOnly(path: string) {
  return renderTree(mobileOnlyRoutes, path);
}

function renderTree(tree: RouteObject[], path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(tree, { initialEntries: [path] });
  render(
    <I18nProvider initialLanguage="en">
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </I18nProvider>,
  );
  return { router, queryClient };
}
