import { zodResolver } from "@hookform/resolvers/zod";
import { Barcode, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { applyMappedApiFieldErrors } from "@/components/forms/mapped-form-errors";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { ProductBarcodeResponse, ProductResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { fieldMessage } from "@/lib/i18n/error-message";

import { addProductBarcode, removeProductBarcode, useProductsCache } from "./api";
import { barcodeInputSchema, MAX_BARCODES, type BarcodeInputForm, type BarcodeInputValues } from "./schemas";

/**
 * Barcodes of one product.
 *   POST   {b}/products/{id}/barcodes { barcode }  → 201 whole product (409 DUPLICATE_BARCODE, 422 TOO_MANY_BARCODES)
 *   DELETE {b}/products/{id}/barcodes/{barcode_id} → 200 whole product
 * Both work on deactivated products. Read-only (no controls) without product:manage on an active business.
 */
export function BarcodeManager({
  businessId,
  product,
  canManage,
  canSeeCost,
  formatDate,
}: {
  businessId: string;
  product: ProductResponse;
  canManage: boolean;
  canSeeCost: boolean;
  formatDate: (iso: string) => string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const cache = useProductsCache(businessId, { canSeeCost });
  const businessCache = useBusinessCache();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [removing, setRemoving] = useState<ProductBarcodeResponse | null>(null);
  const [removePending, setRemovePending] = useState(false);
  const full = product.barcodes.length >= MAX_BARCODES;
  const { register, handleSubmit, setError, reset, formState } = useForm<BarcodeInputForm, unknown, BarcodeInputValues>({
    resolver: zodResolver(barcodeInputSchema),
    defaultValues: { barcode: "" },
  });
  const inputError = formState.errors.barcode?.message;

  const handleWriteError = (apiError: ApiError) => {
    if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(businessId);
    if (apiError.code === "NOT_FOUND" || apiError.code === "TOO_MANY_BARCODES") void cache.productChanged(product.id);
  };

  const add = handleSubmit(async ({ barcode }) => {
    setFormError(null);
    setPending(true);
    try {
      const saved = await addProductBarcode(businessId, product.id, { barcode });
      await cache.productSaved(saved);
      reset({ barcode: "" });
      toast.show({ tone: "success", title: t("barcodes.added", { barcode }) });
    } catch (error) {
      const apiError = toApiError(error);
      handleWriteError(apiError);
      const mapped = applyMappedApiFieldErrors(apiError, setError, (field) => (field === "barcode" ? "barcode" : null));
      if (!mapped) setFormError(apiError);
    } finally {
      setPending(false);
    }
  });

  const remove = async () => {
    if (!removing) return;
    setRemovePending(true);
    try {
      const saved = await removeProductBarcode(businessId, product.id, removing.id);
      await cache.productSaved(saved);
      toast.show({ tone: "success", title: t("barcodes.removed", { barcode: removing.barcode }) });
      setRemoving(null);
    } catch (error) {
      const apiError = toApiError(error);
      handleWriteError(apiError);
      setFormError(apiError);
      setRemoving(null);
    } finally {
      setRemovePending(false);
    }
  };

  return (
    <Card aria-labelledby="product-barcodes-title">
      <CardHeader
        title={t("barcodes.title")}
        titleId="product-barcodes-title"
        actions={
          <span className="text-[12px] font-semibold text-fg-subtle tabular">
            {t("barcodes.count", { count: product.barcodes.length, max: MAX_BARCODES })}
          </span>
        }
      />
      <div className="space-y-3 px-6 pt-5 pb-6">
        {formError ? <ErrorAlert error={formError} /> : null}
        {product.barcodes.length === 0 ? (
          <p className="rounded-2xl bg-surface-raised px-4 py-4 text-[13px] text-fg-muted">{t("barcodes.empty")}</p>
        ) : (
          <ul className="space-y-2">
            {product.barcodes.map((item) => (
              <li
                key={item.id}
                className="flex min-h-[55px] items-center justify-between gap-3 rounded-2xl bg-surface-raised px-4 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Barcode className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[14px] font-bold text-fg tabular">{item.barcode}</p>
                    <p className="text-[11px] text-fg-subtle">{t("barcodes.addedOn", { date: formatDate(item.created_at) })}</p>
                  </div>
                </div>
                {canManage ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-[34px] text-danger hover:text-danger"
                    aria-label={t("barcodes.remove", { barcode: item.barcode })}
                    title={t("barcodes.removeConfirm")}
                    onClick={() => {
                      setRemoving(item);
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {canManage ? (
          full ? (
            <p className="text-[12px] font-medium text-fg-subtle">{t("barcodes.limit")}</p>
          ) : (
            <form onSubmit={(event) => void add(event)} noValidate>
              <label htmlFor="new-barcode" className="mb-1.5 block text-sm font-medium text-fg">
                {t("barcodes.input")}
              </label>
              <div className="flex gap-2">
                <Input
                  id="new-barcode"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={74}
                  className="font-mono tabular"
                  placeholder={t("lookup.placeholder")}
                  invalid={Boolean(inputError)}
                  aria-describedby={inputError ? "new-barcode-error" : undefined}
                  {...register("barcode")}
                />
                <Button
                  type="submit"
                  variant="secondary"
                  loading={pending}
                  leadingIcon={<Plus className="size-3.5" strokeWidth={3} aria-hidden />}
                >
                  {t("barcodes.add")}
                </Button>
              </div>
              {inputError ? (
                <p id="new-barcode-error" className="mt-1.5 text-xs text-danger animate-fade-in">
                  {fieldMessage(inputError, t)}
                </p>
              ) : null}
            </form>
          )
        ) : null}
      </div>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
        }}
        onConfirm={() => void remove()}
        loading={removePending}
        tone="danger"
        title={t("barcodes.removeTitle", { barcode: removing?.barcode ?? "" })}
        description={t("barcodes.removeDescription")}
        confirmLabel={t("barcodes.removeConfirm")}
      />
    </Card>
  );
}
