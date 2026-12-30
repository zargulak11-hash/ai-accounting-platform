import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useFieldArray, useForm, type UseFormSetError } from "react-hook-form";

import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { useCategories } from "@/features/categories/api";
import { useProductUnits } from "@/features/product-units/api";
import type { CategoryRef } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { fieldMessage } from "@/lib/i18n/error-message";

import {
  DESCRIPTION_MAX,
  MAX_BARCODES,
  NAME_MAX,
  productFormSchema,
  SKU_MAX,
  type ProductForm as ProductFormShape,
  type ProductValues,
} from "./schemas";

/**
 * Product create/edit form. Prices are plain text inputs (decimal strings, never numbers). The barcode list
 * exists only when creating — PATCH does not accept barcodes; they are managed on the product page.
 * The purchase price field is rendered only for `product_cost:read`.
 */
export function ProductForm({
  mode,
  businessId,
  defaultValues,
  currentCategory,
  canSeeCost,
  currency,
  submitLabel,
  pending,
  notice,
  onSubmit,
  onCancel,
}: {
  mode: "create" | "edit";
  businessId: string;
  defaultValues: ProductFormShape;
  /** Edit: the product's current category (may be deactivated — it stays selectable as "keep"). */
  currentCategory: CategoryRef | null;
  canSeeCost: boolean;
  currency: string;
  submitLabel: string;
  pending: boolean;
  /** Form-level messages (API errors, version conflict). */
  notice?: ReactNode;
  onSubmit: (values: ProductValues, setError: UseFormSetError<ProductFormShape>) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, language } = useI18n();
  const units = useProductUnits();
  const categories = useCategories(businessId, "all");
  const { register, control, handleSubmit, setError, formState } = useForm<ProductFormShape, unknown, ProductValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues,
  });
  const { errors } = formState;
  const barcodes = useFieldArray({ control, name: "barcodes" });

  const unitOptions = units.data
    ? units.data.items.map((unit) => ({ value: unit.code, label: unit.labels[language] || unit.code }))
    : [{ value: defaultValues.unit, label: defaultValues.unit }];

  // Active categories can be chosen; the product's own deactivated category can only be kept.
  const all = categories.data?.items ?? [];
  const currentDeactivated =
    currentCategory !== null && all.find((c) => c.id === currentCategory.id)?.status === "deactivated";
  const categoryOptions = [
    { value: "", label: t("product.field.noCategory") },
    ...all
      .filter((c) => c.status === "active" || c.id === currentCategory?.id)
      .map((c) => ({
        value: c.id,
        label: c.status === "active" ? c.name : t("product.field.categoryDeactivated", { name: c.name }),
      })),
  ];
  // Before the list loads (or if the current category is missing from it), keep the current value selectable.
  if (currentCategory !== null && !categoryOptions.some((o) => o.value === currentCategory.id)) {
    categoryOptions.push({ value: currentCategory.id, label: currentCategory.name });
  }

  const submit = handleSubmit((values) => onSubmit(values, setError));
  const barcodesError = errors.barcodes?.message ?? errors.barcodes?.root?.message;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-5">
      {notice}

      <Card aria-labelledby="product-basics">
        <CardHeader title={t("product.form.basics")} titleId="product-basics" />
        <div className="grid grid-cols-1 gap-5 px-6 pt-5 pb-6 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label={t("product.field.name")} error={errors.name?.message}>
              {(field) => (
                <Input {...field} autoComplete="off" maxLength={NAME_MAX + 50} data-autofocus="" {...register("name")} />
              )}
            </FormField>
          </div>
          <FormField label={t("product.field.sku")} hint={t("product.field.skuHint")} optional error={errors.sku?.message}>
            {(field) => (
              <Input
                {...field}
                autoComplete="off"
                spellCheck={false}
                maxLength={SKU_MAX + 10}
                className="font-mono"
                {...register("sku")}
              />
            )}
          </FormField>
          <FormField label={t("product.field.unit")} error={errors.unit?.message}>
            {(field) => <Select {...field} options={unitOptions} {...register("unit")} />}
          </FormField>
          <div className="md:col-span-2">
            <FormField
              label={t("product.field.category")}
              optional
              hint={currentDeactivated ? t("product.field.categoryDeactivatedHint") : undefined}
              error={errors.category_id?.message}
            >
              {(field) => <Select {...field} options={categoryOptions} {...register("category_id")} />}
            </FormField>
          </div>
          <div className="md:col-span-2">
            <FormField label={t("product.field.description")} optional error={errors.description?.message}>
              {(field) => <Textarea {...field} maxLength={DESCRIPTION_MAX + 50} {...register("description")} />}
            </FormField>
          </div>
        </div>
      </Card>

      <Card aria-labelledby="product-pricing">
        <CardHeader title={t("product.form.pricing")} titleId="product-pricing" />
        <div className="grid grid-cols-1 gap-5 px-6 pt-5 pb-6 md:grid-cols-2">
          <FormField
            label={t("product.field.sellingPrice")}
            hint={t("product.field.sellingPriceHint", { currency })}
            error={errors.selling_price?.message}
          >
            {(field) => (
              <Input {...field} inputMode="decimal" autoComplete="off" className="tabular" {...register("selling_price")} />
            )}
          </FormField>
          {canSeeCost ? (
            <FormField
              label={t("product.field.purchasePrice")}
              hint={t("product.field.purchasePriceHint", { currency })}
              optional
              error={errors.purchase_price?.message}
            >
              {(field) => (
                <Input {...field} inputMode="decimal" autoComplete="off" className="tabular" {...register("purchase_price")} />
              )}
            </FormField>
          ) : null}
        </div>
      </Card>

      {mode === "create" ? (
        <Card aria-labelledby="product-barcodes">
          <CardHeader
            title={t("product.form.barcodes")}
            titleId="product-barcodes"
            description={t("product.field.barcodesHint")}
            actions={
              <span className="text-[12px] font-semibold text-fg-subtle tabular">
                {t("barcodes.count", { count: barcodes.fields.length, max: MAX_BARCODES })}
              </span>
            }
          />
          <div className="space-y-3 px-6 pt-5 pb-6">
            {barcodes.fields.map((row, index) => {
              const rowError = errors.barcodes?.[index]?.value?.message;
              const errorId = `barcode-row-${row.id}-error`;
              return (
                <div key={row.id}>
                  <div className="flex gap-2">
                    <label htmlFor={`barcode-row-${row.id}`} className="sr-only">
                      {t("product.field.barcodeRow", { index: index + 1 })}
                    </label>
                    <Input
                      id={`barcode-row-${row.id}`}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={64 + 10}
                      className="font-mono tabular"
                      invalid={Boolean(rowError)}
                      aria-describedby={rowError ? errorId : undefined}
                      placeholder={t("lookup.placeholder")}
                      {...register(`barcodes.${index}.value`)}
                      onKeyDown={(event) => {
                        // Scanners press Enter after the code: move on instead of submitting the whole form.
                        if (event.key === "Enter") {
                          event.preventDefault();
                          if (barcodes.fields.length < MAX_BARCODES && index === barcodes.fields.length - 1) {
                            barcodes.append({ value: "" });
                          }
                        }
                      }}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-[45px] text-danger hover:text-danger"
                      aria-label={t("product.field.removeBarcodeRow", { index: index + 1 })}
                      onClick={() => {
                        barcodes.remove(index);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                  {rowError ? (
                    <p id={errorId} className="mt-1.5 text-xs text-danger animate-fade-in">
                      {fieldMessage(rowError, t)}
                    </p>
                  ) : null}
                </div>
              );
            })}
            {barcodesError ? (
              <p className="text-xs text-danger animate-fade-in" role="alert">
                {fieldMessage(barcodesError, t)}
              </p>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              disabled={barcodes.fields.length >= MAX_BARCODES}
              leadingIcon={<Plus className="size-3.5" strokeWidth={3} aria-hidden />}
              onClick={() => {
                barcodes.append({ value: "" });
              }}
            >
              {t("product.field.addBarcode")}
            </Button>
          </div>
        </Card>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
