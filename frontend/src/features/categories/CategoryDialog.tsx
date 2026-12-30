import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { applyMappedApiFieldErrors } from "@/components/forms/mapped-form-errors";
import { FormField } from "@/components/forms/FormField";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { CategoryResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";

import { createCategory, listCategories, renameCategory, useCategoriesCache } from "./api";
import { categorySchema, CATEGORY_NAME_MAX, type CategoryForm, type CategoryValues } from "./schemas";

/**
 * Create (`category` = null) or rename a category.
 *   POST  {b}/product-categories { name }                  → 201
 *   PATCH {b}/product-categories/{id} { name, version }    → 200 (409 VERSION_CONFLICT when stale)
 * 409 DUPLICATE_CATEGORY lands on the name field. On a version conflict the typed name is kept and "Reload"
 * fetches the latest category (there is no single-category GET: it comes from the list).
 */
export function CategoryDialog({
  businessId,
  open,
  category,
  onClose,
}: {
  businessId: string;
  open: boolean;
  category: CategoryResponse | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const cache = useCategoriesCache(businessId);
  const businessCache = useBusinessCache();
  const [base, setBase] = useState<CategoryResponse | null>(category);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  // The page mounts a fresh dialog (keyed by category) for every open, so state starts from the listed category.
  const { register, handleSubmit, setError, formState } = useForm<CategoryForm, unknown, CategoryValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: category?.name ?? "" },
  });

  const close = () => {
    if (!pending) onClose();
  };

  const reloadLatest = async () => {
    if (!base) return;
    const list = await listCategories(businessId, "all");
    const latest = list.items.find((item) => item.id === base.id) ?? null;
    void cache.categoriesChanged();
    if (latest) setBase(latest);
    setConflict(false);
  };

  const onSubmit = handleSubmit(async ({ name }) => {
    setFormError(null);
    setPending(true);
    try {
      if (base) {
        const saved = await renameCategory(businessId, base.id, { name, version: base.version });
        toast.show({ tone: "success", title: t("categories.renamed", { name: saved.name }) });
      } else {
        const saved = await createCategory(businessId, { name });
        toast.show({ tone: "success", title: t("categories.created", { name: saved.name }) });
      }
      void cache.categoriesChanged();
      onClose();
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === "VERSION_CONFLICT") {
        setConflict(true);
        return;
      }
      if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(businessId);
      if (apiError.code === "NOT_FOUND") void cache.categoriesChanged();
      const mapped = applyMappedApiFieldErrors(apiError, setError, (field) => (field === "name" ? "name" : null));
      if (!mapped) setFormError(apiError);
    } finally {
      setPending(false);
    }
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!pending}
      title={category ? t("categories.rename.title", { name: category.name }) : t("categories.create.title")}
      description={t("categories.create.description")}
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
        {conflict ? (
          <Alert
            tone="warning"
            title={t("errors.VERSION_CONFLICT")}
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void reloadLatest();
                }}
              >
                {t("common.reload")}
              </Button>
            }
          />
        ) : null}
        {formError ? <ErrorAlert error={formError} /> : null}
        <FormField label={t("categories.field.name")} error={formState.errors.name?.message}>
          {(field) => (
            <Input
              {...field}
              autoComplete="off"
              maxLength={CATEGORY_NAME_MAX + 20}
              data-autofocus=""
              {...register("name")}
            />
          )}
        </FormField>
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} disabled={pending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={pending}>
            {t(category ? "categories.rename.submit" : "categories.create.submit")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
