import { lazy, Suspense } from "react";
import { Outlet } from "react-router";

import { BrandIntro } from "@/features/landing/BrandIntro";
import { useIsAuthenticated } from "@/lib/auth/session";
import { useI18n } from "@/lib/i18n/context";

/** The public website is its own chunk: signed-in users never download it. */
const LandingPage = lazy(() =>
  import("@/features/landing/LandingPage").then((module) => ({ default: module.LandingPage })),
);

/**
 * "/" — the public FINLEDIQ website for visitors, the app for signed-in users.
 *
 * Authentication is known synchronously (tokens live only in memory, so there is no session to restore on page
 * load): there is no "unknown" state in which the wrong page could flash. Signed-in users continue to the nested
 * routes, i.e. the unchanged start-page logic (forced password change → set-password; otherwise startPathFor).
 *
 * `publicOnly`: the mobile-only website (web app switched off, see app/router.tsx) always shows the landing page.
 */
export function HomeGate({ publicOnly = false }: { publicOnly?: boolean }) {
  const isAuthenticated = useIsAuthenticated();
  const { t } = useI18n();
  if (isAuthenticated && !publicOnly) return <Outlet />;
  return (
    <>
      {/* Small and not lazy: it covers the landing chunk while that loads. Once per tab session; never signed in. */}
      <BrandIntro />
      {/* Fallback in the website's own lavender (not the app theme), so a slow chunk load shows no Emerald flash. */}
      <Suspense
        fallback={
          <div className="min-h-dvh bg-(--fq-canvas-soft)" role="status" aria-label={t("common.loading")} aria-busy="true" />
        }
      >
        <LandingPage />
      </Suspense>
    </>
  );
}
