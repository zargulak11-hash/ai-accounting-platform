import { useMemo } from "react";
import { useParams } from "react-router";

import { AppShell, type NavItem } from "@/components/layout/AppShell";
import { BusinessNotFoundState, LoadFailedState } from "@/components/layout/StatusStates";
import { PageSpinner } from "@/components/ui/Spinner";
import { useBusiness } from "@/features/business/api";
import { BusinessContext, createBusinessAccess } from "@/features/business/business-context";
import { DeactivatedBanner } from "@/features/business/DeactivatedBanner";
import { isApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";

import { isUuid, paths } from "./paths";

/** Loads the business named in the URL and provides it (with the caller's permissions) to child routes. */
export function BusinessGate() {
  const { businessId } = useParams();
  if (!isUuid(businessId)) {
    return (
      <AppShell>
        <BusinessNotFoundState />
      </AppShell>
    );
  }
  return <LoadedBusiness businessId={businessId} />;
}

function LoadedBusiness({ businessId }: { businessId: string }) {
  const { t } = useI18n();
  const query = useBusiness(businessId);
  const access = useMemo(() => (query.data ? createBusinessAccess(query.data) : null), [query.data]);

  if (query.isPending) return <PageSpinner label={t("common.loading")} />;
  if (query.isError || access === null) {
    const notFound = isApiError(query.error) && query.error.status === 404;
    return (
      <AppShell>
        {notFound ? (
          <BusinessNotFoundState />
        ) : (
          <LoadFailedState
            error={query.error}
            onRetry={() => {
              void query.refetch();
            }}
          />
        )}
      </AppShell>
    );
  }

  // Reference sidebar order: Асосӣ (overview) … Танзимот (settings) last.
  const nav: NavItem[] = [{ to: paths.business(businessId), label: "nav.overview", end: true }];
  if (access.can("product:read")) {
    nav.push(
      { to: paths.products(businessId), label: "nav.products" },
      { to: paths.categories(businessId), label: "nav.categories" },
    );
  }
  nav.push({ to: paths.businessProfile(businessId), label: "nav.profile" });
  if (access.can("member:read")) nav.push({ to: paths.businessStaff(businessId), label: "nav.staff" });
  nav.push({ to: paths.businessSettings(businessId), label: "nav.settings" });

  return (
    <BusinessContext value={access}>
      <AppShell nav={nav} notice={<DeactivatedBanner />} />
    </BusinessContext>
  );
}
