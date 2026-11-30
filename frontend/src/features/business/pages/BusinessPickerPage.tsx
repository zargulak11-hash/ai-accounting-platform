import { clsx } from "clsx";
import { Building2, Plus, Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMe } from "@/features/account/api";
import { toApiError } from "@/lib/api/errors";
import type { BusinessSort, BusinessStatusFilter, BusinessSummary } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import type { MessageKey } from "@/lib/i18n/translate";
import { paths } from "@/routes/paths";

import { useBusinessList } from "../api";

const PAGE_SIZE = 12;
const STATUSES: readonly { value: BusinessStatusFilter; label: MessageKey }[] = [
  { value: "active", label: "businesses.filter.active" },
  { value: "deactivated", label: "businesses.filter.deactivated" },
  { value: "all", label: "businesses.filter.all" },
];
const SORTS: readonly { value: BusinessSort; label: MessageKey }[] = [
  { value: "-created_at", label: "businesses.sort.newest" },
  { value: "created_at", label: "businesses.sort.oldest" },
  { value: "name", label: "businesses.sort.nameAsc" },
  { value: "-name", label: "businesses.sort.nameDesc" },
  { value: "-updated_at", label: "businesses.sort.updated" },
  { value: "updated_at", label: "businesses.sort.updatedOldest" },
];
const SEARCH_MAX = 100;

function readStatus(value: string | null): BusinessStatusFilter {
  return STATUSES.some((s) => s.value === value) ? (value as BusinessStatusFilter) : "active";
}
function readSort(value: string | null): BusinessSort {
  return SORTS.some((s) => s.value === value) ? (value as BusinessSort) : "-created_at";
}
function readPage(value: string | null): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page >= 1 ? page : 1;
}

/**
 * GET /businesses — the caller's businesses with ACTIVE membership (search, status, sort, paging; state
 * kept in the URL). Memberships an owner deactivated are not listed by the backend; /me reports them.
 */
export function BusinessPickerPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = readStatus(searchParams.get("status"));
  const sort = readSort(searchParams.get("sort"));
  const page = readPage(searchParams.get("page"));
  const q = (searchParams.get("q") ?? "").slice(0, SEARCH_MAX);
  const [searchText, setSearchText] = useState(q);

  const update = (changes: Record<string, string | null>) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  };

  // Debounced search → URL (resets to page 1).
  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      update({ q: trimmed, page: null });
    }, 300);
    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `update` is recreated each render; q/searchText drive this
  }, [searchText, q]);

  const list = useBusinessList({ page, page_size: PAGE_SIZE, status, sort, ...(q ? { q } : {}) });
  const me = useMe();
  const revoked = (me.data?.businesses ?? []).filter((m) => m.status === "deactivated");
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;
  const filtered = q !== "" || status !== "active";

  return (
    <>
      <PageHeader
        title={t("page.businesses.title")}
        description={t("businesses.description")}
        actions={
          <Link to={paths.newBusiness} className={buttonClasses({ className: "w-full sm:w-auto" })}>
            <Plus className="size-3.5" strokeWidth={3} aria-hidden />
            {t("businesses.create")}
          </Link>
        }
      />

      {revoked.length > 0 ? (
        <Alert tone="info" className="mb-5">
          {t("businesses.revoked", { names: revoked.map((m) => m.business_name).join(", ") })}
        </Alert>
      ) : null}

      <div className="mb-[18px] flex flex-col gap-3 lg:flex-row lg:items-center">
        <label className="relative block w-full lg:max-w-[320px]">
          <span className="sr-only">{t("businesses.search")}</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Input
            type="search"
            value={searchText}
            maxLength={SEARCH_MAX}
            placeholder={t("businesses.search")}
            className="pl-10"
            onChange={(event) => {
              setSearchText(event.target.value);
            }}
          />
        </label>
        <div role="group" aria-label={t("businesses.filter.label")} className="flex rounded-xl bg-field p-1">
          {STATUSES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={status === option.value}
              onClick={() => {
                update({ status: option.value === "active" ? null : option.value, page: null });
              }}
              className={clsx(
                "h-[37px] flex-1 rounded-lg px-4 text-[13px] font-bold transition-colors lg:flex-none",
                status === option.value
                  ? "bg-nav-active text-fg shadow-[inset_0_0_0_1px_var(--color-nav-active-line)]"
                  : "text-fg-nav hover:text-fg",
              )}
            >
              {t(option.label)}
            </button>
          ))}
        </div>
        <label className="block w-full lg:ml-auto lg:w-[210px]">
          <span className="sr-only">{t("businesses.sort.label")}</span>
          <Select
            value={sort}
            options={SORTS.map((option) => ({ value: option.value, label: t(option.label) }))}
            onChange={(event) => {
              update({ sort: event.target.value === "-created_at" ? null : event.target.value, page: null });
            }}
          />
        </label>
      </div>

      {list.isPending ? (
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[150px] rounded-card" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorAlert
          error={toApiError(list.error)}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void list.refetch();
              }}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : list.data.items.length === 0 ? (
        <Card>
          {filtered ? (
            <EmptyState
              icon={SearchX}
              title={t("businesses.noResults.title")}
              description={t("businesses.noResults.description")}
            />
          ) : (
            <EmptyState
              icon={Building2}
              title={t("businesses.empty.title")}
              description={t("businesses.empty.description")}
              action={
                <Link to={paths.newBusiness} className={buttonClasses()}>
                  <Plus className="size-3.5" strokeWidth={3} aria-hidden />
                  {t("businesses.create")}
                </Link>
              }
            />
          )}
        </Card>
      ) : (
        <>
          <ul className={clsx("grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-3", list.isFetching && "opacity-70")}>
            {list.data.items.map((item) => (
              <li key={item.id}>
                <BusinessCard business={item} />
              </li>
            ))}
          </ul>
          <nav className="mt-6 flex flex-wrap items-center justify-between gap-3" aria-label={t("businesses.pagination", { page, pages })}>
            <p className="text-[12px] font-medium text-fg-subtle">
              {t("businesses.total", { count: list.data.total })} · {t("businesses.pagination", { page, pages })}
            </p>
            {pages > 1 ? (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => {
                    update({ page: page - 1 <= 1 ? null : String(page - 1) });
                  }}
                >
                  {t("common.previous")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= pages}
                  onClick={() => {
                    update({ page: String(page + 1) });
                  }}
                >
                  {t("common.next")}
                </Button>
              </div>
            ) : null}
          </nav>
        </>
      )}
    </>
  );
}

function BusinessCard({ business }: { business: BusinessSummary }) {
  const { t } = useI18n();
  return (
    <Link
      to={paths.business(business.id)}
      className="group block h-full rounded-card focus-visible:outline-offset-4"
    >
      <Card className="flex h-full flex-col gap-4 p-6 transition-colors group-hover:border-brand-400/30">
        <div className="flex items-center gap-3">
          {business.logo_url ? (
            <img
              src={business.logo_url}
              alt=""
              referrerPolicy="no-referrer"
              className="size-9 shrink-0 rounded-full bg-surface-inset object-contain"
            />
          ) : (
            <Avatar name={business.name} tone={business.my_role === "owner" ? "gold" : "brand"} />
          )}
          <div className="min-w-0">
            <p className="truncate text-[17px] leading-6 font-bold text-fg">{business.name}</p>
            <p className="truncate text-[12px] font-medium text-fg-subtle">
              {business.city ?? "—"} · <span className="font-bold text-gold-400">{business.base_currency}</span>
            </p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          <Badge size="sm" tone="neutral">
            {t(business.my_role === "owner" ? "role.owner" : "role.seller")}
          </Badge>
          <Badge size="sm" tone={business.status === "active" ? "brand" : "gold"}>
            {t(business.status === "active" ? "status.active" : "status.deactivated")}
          </Badge>
        </div>
      </Card>
    </Link>
  );
}
