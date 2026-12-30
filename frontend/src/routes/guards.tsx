/**
 * Route guards. They shape navigation only — the backend enforces authentication, forced password
 * change, permissions and tenant isolation on every request.
 */
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";

import { LoadFailedState } from "@/components/layout/StatusStates";
import { PageSpinner } from "@/components/ui/Spinner";
import { useMe } from "@/features/account/api";
import type { MeResponse } from "@/lib/api/types";
import { lastSessionEndReason, useIsAuthenticated } from "@/lib/auth/session";
import { useI18n } from "@/lib/i18n/context";
import { ThemeUserBinding } from "@/lib/theme/ThemeUserBinding";

import { paths } from "./paths";
import { safeReturnPath } from "./return-path";
import { startPathFor } from "./start-path";

export interface RedirectState {
  from?: string;
}

/**
 * Sign-in and sign-up: once signed in, continue to the page the user originally asked for (if any),
 * otherwise the start page. A pending forced password change is enforced by RequirePasswordSet there.
 */
export function RequireGuest() {
  const isAuthenticated = useIsAuthenticated();
  const location = useLocation();
  if (!isAuthenticated) return <Outlet />;
  return <Navigate to={safeReturnPath(location.state) ?? paths.home} replace />;
}

/**
 * Any signed-in page: otherwise go to sign-in and remember where the user wanted to go —
 * except after a deliberate sign-out, so the next person on a shared device starts fresh.
 */
export function RequireAuth() {
  const isAuthenticated = useIsAuthenticated();
  const location = useLocation();
  if (!isAuthenticated) {
    const state: RedirectState | null =
      lastSessionEndReason() === "signed-out" ? null : { from: `${location.pathname}${location.search}` };
    return <Navigate to={paths.login} replace state={state} />;
  }
  return <Outlet />;
}

function MeGate({ children }: { children: (me: MeResponse) => ReactNode }) {
  const { t } = useI18n();
  const me = useMe();
  if (me.isPending) return <PageSpinner label={t("common.loading")} />;
  if (me.isError) {
    return (
      <LoadFailedState
        error={me.error}
        onRetry={() => {
          void me.refetch();
        }}
      />
    );
  }
  return (
    <>
      {/* Each signed-in user gets their own saved appearance (never another account's). */}
      <ThemeUserBinding userId={me.data.id} />
      {children(me.data)}
    </>
  );
}

/** Normal app pages: a pending forced password change (BR-05) must be completed first. */
export function RequirePasswordSet() {
  return (
    <MeGate>{(me) => (me.must_change_password ? <Navigate to={paths.setPassword} replace /> : <Outlet />)}</MeGate>
  );
}

/** The "set a new password" screen is only for users who must change their password. */
export function RequirePasswordChangePending() {
  return (
    <MeGate>{(me) => (me.must_change_password ? <Outlet /> : <Navigate to={paths.home} replace />)}</MeGate>
  );
}

export function HomeRedirect() {
  return <MeGate>{(me) => <Navigate to={startPathFor(me)} replace />}</MeGate>;
}
