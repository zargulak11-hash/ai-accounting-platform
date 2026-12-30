/**
 * Business overview — the reference dashboard layout filled ONLY with Module 01 data:
 * GET /me (name), GET /businesses/{id} (business), GET /businesses/{id}/settings,
 * GET /businesses/{id}/members (owner only). No financial figures, charts, AI or activity data.
 */
import { ArrowUpRight, Plus } from "lucide-react";
import { Link } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card, CardHeader, InsetPanel } from "@/components/ui/Card";
import { DocumentCard } from "@/components/ui/DocumentCard";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { ListRow } from "@/components/ui/ListRow";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useMe } from "@/features/account/api";
import { useBusinessSettings } from "@/features/business/api";
import { useBusinessAccess } from "@/features/business/business-context";
import { useMembers } from "@/features/members/api";
import { toApiError } from "@/lib/api/errors";
import type { BusinessResponse, MemberListResponse } from "@/lib/api/types";
import { countryName, formatBusinessDate, formatLongDate, greetingKey } from "@/lib/format/date";
import { useI18n } from "@/lib/i18n/context";
import { LANGUAGE_NAMES } from "@/lib/i18n/translate";
import { paths } from "@/routes/paths";

export function OverviewPage() {
  const { t, language } = useI18n();
  const { business, can, canChange } = useBusinessAccess();
  const me = useMe();
  const settings = useBusinessSettings(business.id);
  const canReadMembers = can("member:read");
  const members = useMembers(business.id, { enabled: canReadMembers });

  const name = me.data?.full_name ?? "";
  const title = name ? t(greetingKey(business.timezone), { name }) : t("page.overview.title");
  const subtitle = `${formatLongDate(language, business.timezone)} · ${business.name}`;

  return (
    <>
      <PageHeader
        title={title}
        description={subtitle}
        actions={
          canChange("member:manage") ? (
            <Link to={paths.businessStaff(business.id)} className={buttonClasses({ className: "w-full sm:w-auto" })}>
              <Plus className="size-3.5" strokeWidth={3} aria-hidden />
              {t("overview.addSeller")}
            </Link>
          ) : null
        }
      />

      <HeroCard business={business} canEdit={canChange("business:update")} />

      <div className="mt-[15px] grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
        {canReadMembers ? <StaffStats members={members} /> : <SellerStats business={business} />}
        <SettingsStats settings={settings} />
      </div>

      <div className="mt-[18px] grid grid-cols-1 gap-[18px] lg:grid-cols-2">
        <ContactsCard business={business} />
        {canReadMembers ? (
          <StaffCard businessId={business.id} members={members} />
        ) : (
          <SettingsCard settings={settings} />
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------------------------------------- hero

function HeroCard({ business, canEdit }: { business: BusinessResponse; canEdit: boolean }) {
  const { t, language } = useI18n();
  const details = [business.city, business.address].filter(Boolean).join(" · ");
  const notSet = "—";

  return (
    <Card className="grid gap-[22px] px-6 pt-6 pb-[23px] lg:grid-cols-[minmax(0,1fr)_308px] lg:pr-[22px] lg:pl-[25px]">
      <div className="min-w-0">
        <p className="text-[13px] leading-5 font-medium text-fg-muted">{t("overview.hero.label")}</p>
        <p className="mt-2 flex min-w-0 items-baseline gap-3">
          <span
            className="truncate text-[36px] leading-[48px] font-extrabold tracking-[-0.03em] text-fg sm:text-[52px] sm:leading-[60px]"
            title={business.name}
          >
            {business.name}
          </span>
          <span className="shrink-0 text-[20px] font-bold text-gold-400">{business.base_currency}</span>
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Badge tone={business.status === "active" ? "brand" : "gold"}>
            {t(business.status === "active" ? "status.active" : "status.deactivated")}
          </Badge>
          <Badge tone="neutral">{t(business.my_role === "owner" ? "role.owner" : "role.seller")}</Badge>
        </div>
        <InsetPanel className="mt-[17px] flex min-h-[58px] items-center justify-between gap-3 py-2.5 pr-2.5 pl-[18px]">
          <p className="min-w-0 truncate text-[13px] font-medium text-fg-muted">
            {business.status === "deactivated"
              ? t("overview.hero.deactivated")
              : details || t("overview.hero.noDetails")}
          </p>
          <Link
            to={paths.businessProfile(business.id)}
            aria-label={t("overview.hero.openProfile")}
            title={t("overview.hero.openProfile")}
            className={buttonClasses({ variant: "gold", size: "icon" })}
          >
            <ArrowUpRight className="size-[18px]" strokeWidth={2.5} aria-hidden />
          </Link>
        </InsetPanel>
      </div>

      <DocumentCard
        className="self-start lg:mt-[-4px]"
        heading={`${t("overview.document.heading")} · ${business.country_code}`}
        corner={formatBusinessDate(business.created_at, "DD.MM.YYYY", business.timezone)}
        lines={[
          { label: t("overview.document.legalName"), value: business.legal_name ?? notSet, tone: business.legal_name ? "default" : "muted" },
          { label: t("overview.document.taxId"), value: business.tax_identification_number ?? notSet, tone: business.tax_identification_number ? "brand" : "muted" },
          { label: t("overview.document.registrationNumber"), value: business.registration_number ?? notSet, tone: business.registration_number ? "brand" : "muted" },
          { label: t("overview.document.country"), value: countryName(business.country_code, language) },
        ]}
        actions={
          <>
            {canEdit ? (
              <Link
                to={paths.businessProfile(business.id)}
                className={buttonClasses({ variant: "cream", size: "sm", className: "w-[110px]" })}
              >
                {t("overview.document.edit")}
              </Link>
            ) : (
              <span />
            )}
            <Link
              to={paths.businessProfile(business.id)}
              className={buttonClasses({ variant: "documentLink", size: "inline", className: "pr-3" })}
            >
              {t("overview.document.view")}
            </Link>
          </>
        }
      />
    </Card>
  );
}

// ------------------------------------------------------------------------------------------- KPI row

type MembersQuery = ReturnType<typeof useMembers>;
type SettingsQuery = ReturnType<typeof useBusinessSettings>;

function StatSkeleton() {
  return (
    <div className="min-h-[130px] rounded-card border border-line bg-surface bg-card p-6" aria-hidden>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-7 w-28" />
      <Skeleton className="mt-3 h-3 w-32" />
    </div>
  );
}

function memberCounts(data: MemberListResponse) {
  const sellers = data.items.filter((m) => m.role === "seller");
  return {
    total: data.total,
    active: data.items.filter((m) => m.status === "active").length,
    activeSellers: sellers.filter((m) => m.status === "active").length,
    deactivatedSellers: sellers.filter((m) => m.status === "deactivated").length,
  };
}

function StaffStats({ members }: { members: MembersQuery }) {
  const { t } = useI18n();
  if (members.isPending) return <><StatSkeleton /><StatSkeleton /></>;
  if (members.isError) return <ErrorAlert className="sm:col-span-2" error={toApiError(members.error)} />;
  const counts = memberCounts(members.data);
  return (
    <>
      <StatCard
        label={t("overview.stat.staff")}
        value={counts.total}
        note={t("overview.stat.staffNote", { count: counts.active })}
      />
      <StatCard
        label={t("overview.stat.sellers")}
        value={counts.activeSellers}
        note={
          counts.deactivatedSellers > 0
            ? t("overview.stat.sellersDeactivated", { count: counts.deactivatedSellers })
            : t("overview.stat.sellersAllActive")
        }
        noteTone={counts.deactivatedSellers > 0 ? "danger" : "brand"}
      />
    </>
  );
}

function SellerStats({ business }: { business: BusinessResponse }) {
  const { t } = useI18n();
  return (
    <>
      <StatCard label={t("overview.stat.role")} value={t("role.seller")} note={t("overview.stat.roleNote")} />
      <StatCard
        label={t("overview.stat.status")}
        value={t(business.status === "active" ? "status.active" : "status.deactivated")}
        note={t("overview.stat.statusNote", {
          date: formatBusinessDate(business.created_at, "DD.MM.YYYY", business.timezone),
        })}
        noteTone="muted"
      />
    </>
  );
}

function SettingsStats({ settings }: { settings: SettingsQuery }) {
  const { t } = useI18n();
  if (settings.isPending) return <><StatSkeleton /><StatSkeleton /></>;
  if (settings.isError) return <ErrorAlert className="sm:col-span-2" error={toApiError(settings.error)} />;
  return (
    <>
      <StatCard
        label={t("overview.stat.currency")}
        value={settings.data.base_currency}
        valueTone="gold"
        note={t("overview.stat.currencyNote")}
      />
      <StatCard
        label={t("overview.stat.timezone")}
        value={settings.data.timezone}
        note={t("overview.stat.timezoneNote", { format: settings.data.date_format })}
        noteTone="gold"
      />
    </>
  );
}

// ------------------------------------------------------------------------------------------- bottom row

function ContactsCard({ business }: { business: BusinessResponse }) {
  const { t } = useI18n();
  const rows = [
    { label: t("overview.contacts.city"), value: business.city },
    { label: t("overview.contacts.address"), value: business.address },
    { label: t("overview.contacts.phone"), value: business.phone },
    { label: t("overview.contacts.email"), value: business.email },
    { label: t("overview.contacts.website"), value: business.website },
  ];
  return (
    <Card>
      <CardHeader title={t("overview.contacts.title")} />
      <dl className="space-y-3 px-6 pt-[15px] pb-6">
        {rows.map((row) => (
          <div key={row.label} className="flex min-h-[55px] items-center justify-between gap-4 rounded-2xl bg-surface-raised px-4">
            <dt className="shrink-0 text-[13px] font-medium text-fg-muted">{row.label}</dt>
            <dd className={row.value ? "min-w-0 truncate text-[13px] font-bold text-fg" : "text-[13px] font-medium text-fg-subtle"}>
              {row.value ?? t("overview.contacts.notSet")}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function StaffCard({ businessId, members }: { businessId: string; members: MembersQuery }) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader
        title={t("overview.staff.title")}
        actions={
          <Link to={paths.businessStaff(businessId)} className={buttonClasses({ variant: "link", size: "inline" })}>
            {t("common.viewAll")}
          </Link>
        }
      />
      <div className="space-y-3 px-6 pt-[15px] pb-6">
        {members.isPending ? (
          <>
            <Skeleton className="h-[55px] w-full rounded-2xl" />
            <Skeleton className="h-[55px] w-full rounded-2xl" />
          </>
        ) : members.isError ? (
          <ErrorAlert error={toApiError(members.error)} />
        ) : (
          <>
            {members.data.items.slice(0, 5).map((member) => (
              <ListRow
                key={member.id}
                leading={<Avatar name={member.full_name} tone={member.role === "owner" ? "gold" : "brand"} />}
                title={member.full_name}
                meta={`${t(member.role === "owner" ? "role.owner" : "role.seller")} · ${member.phone}`}
                trailing={t(member.status === "active" ? "status.active" : "status.deactivated")}
                trailingTone={member.status === "active" ? "brand" : "danger"}
              />
            ))}
            {members.data.items.every((m) => m.role !== "seller") ? (
              <p className="px-1 text-[13px] font-medium text-fg-muted">{t("overview.staff.empty")}</p>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

function SettingsCard({ settings }: { settings: SettingsQuery }) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader title={t("overview.settings.title")} />
      <div className="space-y-3 px-6 pt-[15px] pb-6">
        {settings.isPending ? (
          <Skeleton className="h-[55px] w-full rounded-2xl" />
        ) : settings.isError ? (
          <ErrorAlert error={toApiError(settings.error)} />
        ) : (
          <>
            <ListRow title={t("overview.settings.language")} trailing={LANGUAGE_NAMES[settings.data.language]} />
            <ListRow title={t("overview.settings.dateFormat")} trailing={settings.data.date_format} />
            <ListRow title={t("overview.stat.currency")} trailing={settings.data.base_currency} trailingTone="gold" />
            <ListRow title={t("overview.stat.timezone")} trailing={settings.data.timezone} />
          </>
        )}
      </div>
    </Card>
  );
}
