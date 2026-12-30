import { ArrowLeft, PackageCheck, PackageX, Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { LoadFailedState } from "@/components/layout/StatusStates";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DetailRow } from "@/components/ui/DetailRow";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { PageSpinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache, useBusinessSettings } from "@/features/business/api";
import { useBusinessAccess } from "@/features/business/business-context";
import { useCategoryIndex } from "@/features/categories/api";
import { useUnitLabel } from "@/features/product-units/api";
import { isApiError, toApiError, type ApiError } from "@/lib/api/errors";
import type { ProductResponse } from "@/lib/api/types";
import { formatBusinessDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { useI18n } from "@/lib/i18n/context";
import { isUuid, paths } from "@/routes/paths";

import { deactivateProduct, restoreProduct, useProduct, useProductsCache } from "../api";
import { BarcodeManager } from "../BarcodeManager";
import { CategoryLabel, ProductStatusBadge } from "../ProductBits";
import { ProductNotFound } from "../ProductNotFound";

/**
 * GET {b}/products/{id} — details for owners and sellers (sellers: read-only, never a purchase price).
 * Owners on an active business: Edit · Deactivate / Restore (confirmed) · add/remove barcodes.
 */
export function ProductDetailPage() {
  const { productId } = useParams();
  if (!isUuid(productId)) return <ProductNotFound />;
  return <ProductDetail productId={productId} />;
}

const LIFECYCLE_CONFLICTS = new Set(["PRODUCT_ALREADY_DEACTIVATED", "PRODUCT_NOT_DEACTIVATED"]);

function ProductDetail({ productId }: { productId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const { business, can, canChange } = useBusinessAccess();
  const canSeeCost = can("product_cost:read");
  const canManage = canChange("product:manage");
  const query = useProduct(business.id, productId, { canSeeCost });
  const settings = useBusinessSettings(business.id);
  const unitLabel = useUnitLabel();
  const { index: categoryIndex } = useCategoryIndex(business.id);
  const cache = useProductsCache(business.id, { canSeeCost });
  const businessCache = useBusinessCache();
  const [confirming, setConfirming] = useState(false);
  const [statusPending, setStatusPending] = useState(false);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const formatDate = (iso: string) =>
    formatBusinessDate(iso, settings.data?.date_format ?? "DD.MM.YYYY", business.timezone);

  if (query.isPending) return <PageSpinner label={t("common.loading")} />;
  if (query.isError) {
    if (isApiError(query.error) && query.error.status === 404) return <ProductNotFound />;
    return (
      <LoadFailedState
        error={query.error}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const product: ProductResponse = query.data;
  const active = product.status === "active";
  const notSet = t("product.detail.notSet");

  const changeStatus = async () => {
    setActionError(null);
    setStatusPending(true);
    try {
      const saved = active
        ? await deactivateProduct(business.id, product.id)
        : await restoreProduct(business.id, product.id);
      await cache.productSaved(saved);
      toast.show({
        tone: "success",
        title: t(active ? "product.deactivate.done" : "product.restore.done", { name: saved.name }),
      });
    } catch (error) {
      const apiError = toApiError(error);
      if (LIFECYCLE_CONFLICTS.has(apiError.code)) {
        // Someone else already did it: show the current state.
        await cache.productChanged(product.id);
        toast.show({ tone: "info", title: t("catalog.stateChanged") });
      } else {
        if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(business.id);
        if (apiError.code === "NOT_FOUND") void cache.productChanged(product.id);
        setActionError(apiError);
      }
    } finally {
      setStatusPending(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <PageHeader
        title={product.name}
        description={product.sku ? t("products.sku", { sku: product.sku }) : t("page.products.title")}
        actions={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Link to={paths.products(business.id)} className={buttonClasses({ variant: "secondary" })}>
              <ArrowLeft className="size-3.5" aria-hidden />
              {t("product.backToList")}
            </Link>
            {canManage ? (
              <>
                <Link to={paths.editProduct(business.id, product.id)} className={buttonClasses()}>
                  <Pencil className="size-3.5" aria-hidden />
                  {t("product.edit")}
                </Link>
                <Button
                  variant={active ? "secondary" : "gold"}
                  className={active ? "text-danger" : undefined}
                  leadingIcon={
                    active ? <PackageX className="size-4" aria-hidden /> : <PackageCheck className="size-4" aria-hidden />
                  }
                  onClick={() => {
                    setConfirming(true);
                  }}
                >
                  {t(active ? "product.deactivate.action" : "product.restore.action")}
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {!active ? (
        <Alert tone="warning" className="mb-5" title={t("status.deactivated")}>
          {t("product.detail.deactivatedNotice")}
        </Alert>
      ) : null}
      {actionError ? <ErrorAlert error={actionError} className="mb-5" /> : null}

      <div className="grid grid-cols-1 gap-[18px] xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-[18px]">
          <Card aria-labelledby="product-prices-title">
            <CardHeader title={t("product.detail.prices")} titleId="product-prices-title" />
            <div className="grid grid-cols-1 gap-3 px-6 pt-5 pb-6 sm:grid-cols-2">
              <div className="rounded-2xl bg-surface-raised px-4 py-4">
                <p className="text-[12px] font-medium text-fg-muted">{t("product.field.sellingPrice")}</p>
                <p className="mt-1 text-[24px] leading-8 font-extrabold tracking-[-0.01em] text-fg tabular">
                  {formatMoney(product.selling_price, product.currency)}
                </p>
              </div>
              {canSeeCost ? (
                <div className="rounded-2xl bg-surface-raised px-4 py-4">
                  <p className="text-[12px] font-medium text-fg-muted">{t("product.field.purchasePrice")}</p>
                  <p className="mt-1 text-[24px] leading-8 font-extrabold tracking-[-0.01em] text-fg-muted tabular">
                    {product.purchase_price === null ? notSet : formatMoney(product.purchase_price, product.currency)}
                  </p>
                </div>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="product-details-title">
            <CardHeader
              title={t("product.detail.details")}
              titleId="product-details-title"
              actions={<ProductStatusBadge status={product.status} size="md" />}
            />
            <dl className="space-y-2 px-6 pt-5 pb-6">
              <DetailRow label={t("product.field.sku")} value={product.sku} emptyText={notSet} />
              <DetailRow label={t("product.field.unit")} value={unitLabel(product.unit)} emptyText={notSet} />
              <DetailRow
                label={t("product.field.category")}
                value={<CategoryLabel category={product.category} index={categoryIndex} />}
                emptyText={notSet}
              />
              <DetailRow
                label={t("product.field.description")}
                value={product.description ? <span className="whitespace-pre-line">{product.description}</span> : null}
                emptyText={notSet}
              />
            </dl>
          </Card>
        </div>

        <div className="space-y-[18px]">
          <BarcodeManager
            businessId={business.id}
            product={product}
            canManage={canManage}
            canSeeCost={canSeeCost}
            formatDate={formatDate}
          />
          <Card aria-labelledby="product-record-title">
            <CardHeader title={t("product.detail.record")} titleId="product-record-title" />
            <dl className="space-y-2 px-6 pt-5 pb-6">
              <DetailRow label={t("product.detail.createdAt")} value={formatDate(product.created_at)} emptyText={notSet} />
              <DetailRow label={t("product.detail.updatedAt")} value={formatDate(product.updated_at)} emptyText={notSet} />
              {product.deactivated_at ? (
                <DetailRow
                  label={t("product.detail.deactivatedAt")}
                  value={formatDate(product.deactivated_at)}
                  emptyText={notSet}
                />
              ) : null}
            </dl>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onClose={() => {
          setConfirming(false);
        }}
        onConfirm={() => void changeStatus()}
        loading={statusPending}
        tone={active ? "danger" : "default"}
        title={t(active ? "product.deactivate.title" : "product.restore.title", { name: product.name })}
        description={t(active ? "product.deactivate.description" : "product.restore.description")}
        confirmLabel={t(active ? "product.deactivate.action" : "product.restore.action")}
      />
    </>
  );
}
