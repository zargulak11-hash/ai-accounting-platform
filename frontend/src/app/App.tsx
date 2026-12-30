import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { RouterProvider } from "react-router";

import { ToastProvider } from "@/components/ui/ToastProvider";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { DEFAULT_THEME, THEME_SWITCHER_ENABLED } from "@/lib/theme/theme";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";

import { createQueryClient } from "./query-client";
import { createAppRouter } from "./router";

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(createAppRouter);

  return (
    <I18nProvider>
      <ThemeProvider pinnedTheme={THEME_SWITCHER_ENABLED ? undefined : DEFAULT_THEME}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
