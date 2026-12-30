import { ArchiveRestore, FolderTree, Pencil, Plus, Tags, Ban } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/layout/PageHeader";
import { LoadFailedState } from "@/components/layout/StatusStates";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { Skeleton } from "@/components/ui/Skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { useBusinessAccess } from "@/features/business/business-context";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { CatalogStatusFilter, CategoryResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import type { MessageKey } from "@/lib/i18n/translate";

import { deactivateCategory, restoreCategory, useCategories, useCategoriesCache } from "../api";
import { CategoryDialog } from "../CategoryDialog";

const STATUSES: readonly { value: CatalogStatusFilter; label: MessageKey }[] = [
  { value: "active", label: "catalog.filter.active" },
  { value: "deactivated", label: "catalog.filter.deactivated" },
  { value: "all", label: "catalog.filter.all" },
];
const LIFECYCLE_CONFLICTS = new Set(["CATEGORY_ALREADY_DEACTIVATED", "CATEGORY_NOT_DEACTIVATED"]);

/**
 * GET {b}/product-categories (owner and seller; sellers see it read-only). Owners on an active business create,
 * rename (with `version`), deactivate and restore. Categories are never deleted.
 */
export function CategoriesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { business, can, canChange } = useBusinessAccess();
  const canManage = canChange("product:manage");
  const [status, setStatus] = useState<CatalogStatusFilter>("active");
  const list = useCategories(business.id, status);
  const cache = useCategoriesCache(business.id);
  const businessCache = useBusinessCache();
  const [dialog, setDialog] = useState<{ category: CategoryResponse | null } | null>(null);
  const [statusChange, setStatusChange] = useState<CategoryResponse | null>(null);
  const [statusPending, setStatusPending] = useState(false);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const changeStatus = async () => {
    if (!statusChange) return;
    const deactivating = statusChange.status === "active";
    setActionError(null);
    setStatusPending(true);
    try {
      const saved = deactivating
        ? await deactivateCategory(business.id, statusChange.id)
        : await restoreCategory(business.id, statusChange.id);
      toast.show({
        tone: "success",
        title: t(deactivating ? "categories.deactivated" : "categories.restored", { name: saved.name }),
      });
      void cache.categoriesChanged();
    } catch (error) {
      const apiError = toApiError(error);
      if (LIFECYCLE_CONFLICTS.has(apiError.code)) {
        toast.show({ tone: "info", title: t("catalog.stateChanged") });
        void cache.categoriesChanged();
      } else {
        if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(business.id);
        if (apiError.code === "NOT_FOUND") void cache.categoriesChanged();
        setActionError(apiError);
      }
    } finally {
      setStatusPending(false);
      setStatusChange(null);
    }
  };

  const items = list.data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t("page.categories.title")}
        description={list.data ? t("categories.summary", { total: list.data.total }) : t("categories.description")}
        actions={
          canManage ? (
            <Button
              className="w-full sm:w-auto"
              onClick={() => {
                setDialog({ category: null });
              }}
              leadingIcon={<Plus className="size-3.5" strokeWidth={3} aria-hidden />}
            >
              {t("categories.new")}
            </Button>
          ) : null
        }
      />

      {!can("product:manage") ? (
        <Alert tone="info" className="mb-5">
          {t("categories.ownerOnly")}
        </Alert>
      ) : null}
      {actionError ? <ErrorAlert error={actionError} className="mb-5" /> : null}

      <div className="mb-[18px] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedFilter
          label={t("catalog.filter.label")}
          value={status}
          options={STATUSES.map((option) => ({ value: option.value, label: t(option.label) }))}
          onChange={setStatus}
        />
        <p className="text-[12px] text-fg-subtle">{t("categories.description")}</p>
      </div>

      {list.isPending ? (
        <Card className="space-y-3 p-6" aria-hidden>
          <Skeleton className="h-[55px] w-full rounded-2xl" />
          <Skeleton className="h-[55px] w-full rounded-2xl" />
        </Card>
      ) : list.isError ? (
        <LoadFailedState
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : items.length === 0 ? (
        <Card>
          {status === "active" ? (
            <EmptyState
              icon={FolderTree}
              title={t("categories.empty.title")}
              description={t(canManage ? "categories.empty.ownerDescription" : "categories.empty.sellerDescription")}
              action={
                canManage ? (
                  <Button
                    onClick={() => {
                      setDialog({ category: null });
                    }}
                    leadingIcon={<Plus className="size-3.5" strokeWidth={3} aria-hidden />}
                  >
                    {t("categories.new")}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <EmptyState
              icon={Tags}
              title={t("categories.noResults.title")}
              description={t("categories.noResults.description")}
            />
          )}
        </Card>
      ) : (
        <Card aria-labelledby="categories-table-title">
          <h2 id="categories-table-title" className="sr-only">
            {t("page.categories.title")}
          </h2>
          <Table className="min-w-[340px]">
            <THead>
              <tr>
                <TH>{t("categories.col.name")}</TH>
                <TH className="text-right">{t("categories.col.products")}</TH>
                <TH className="hidden sm:table-cell">{t("categories.col.status")}</TH>
                {canManage ? <TH className="text-right">{t("categories.col.actions")}</TH> : null}
              </tr>
            </THead>
            <TBody>
              {items.map((category) => {
                const active = category.status === "active";
                return (
                  <TR key={category.id}>
                    <TD className="max-w-[360px]">
                      <p className="truncate font-bold">{category.name}</p>
                      <div className="mt-1 sm:hidden">
                        <Badge size="sm" tone={active ? "brand" : "danger"} dot>
                          {t(active ? "status.active" : "status.deactivated")}
                        </Badge>
                      </div>
                    </TD>
                    <TD className="text-right font-bold tabular">{category.product_count}</TD>
                    <TD className="hidden sm:table-cell">
                      <Badge size="sm" tone={active ? "brand" : "danger"} dot>
                        {t(active ? "status.active" : "status.deactivated")}
                      </Badge>
                    </TD>
                    {canManage ? (
                      <TD className="text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-[34px]"
                            aria-label={t("categories.renameFor", { name: category.name })}
                            title={t("categories.renameFor", { name: category.name })}
                            onClick={() => {
                              setDialog({ category });
                            }}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className={active ? "size-[34px] text-danger hover:text-danger" : "size-[34px] text-brand-500"}
                            aria-label={t(active ? "categories.deactivateFor" : "categories.restoreFor", {
                              name: category.name,
                            })}
                            title={t(active ? "categories.deactivateFor" : "categories.restoreFor", {
                              name: category.name,
                            })}
                            onClick={() => {
                              setStatusChange(category);
                            }}
                          >
                            {active ? <Ban className="size-4" aria-hidden /> : <ArchiveRestore className="size-4" aria-hidden />}
                          </Button>
                        </div>
                      </TD>
                    ) : null}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}

      {dialog ? (
        <CategoryDialog
          key={dialog.category?.id ?? "new"}
          businessId={business.id}
          open
          category={dialog.category}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={statusChange !== null}
        onClose={() => {
          setStatusChange(null);
        }}
        onConfirm={() => void changeStatus()}
        loading={statusPending}
        tone={statusChange?.status === "active" ? "danger" : "default"}
        title={t(statusChange?.status === "active" ? "categories.deactivate.title" : "categories.restore.title", {
          name: statusChange?.name ?? "",
        })}
        description={t(
          statusChange?.status === "active" ? "categories.deactivate.description" : "categories.restore.description",
        )}
        confirmLabel={t(
          statusChange?.status === "active" ? "categories.deactivate.confirm" : "categories.restore.confirm",
        )}
      />
    </>
  );
}
