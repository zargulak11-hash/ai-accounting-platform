import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { LoadFailedState } from "@/components/layout/StatusStates";
import { applyMappedApiFieldErrors } from "@/components/forms/mapped-form-errors";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { PageSpinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { useBusinessAccess } from "@/features/business/business-context";
import { useCategoriesCache } from "@/features/categories/api";
import { isApiError, toApiError, type ApiError } from "@/lib/api/errors";
import type { ProductResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { isUuid, paths } from "@/routes/paths";

import { updateProduct, useProduct, useProductsCache } from "../api";
import { productFormValues, updateProductPayload } from "../payloads";
import { ProductForm } from "../ProductForm";
import { ProductNotFound } from "../ProductNotFound";
import { productFieldPath } from "../schemas";

/** PATCH {b}/products/{id}: changed fields + `version`. Requires product:manage and an active business. */
export function ProductEditPage() {
  const { productId } = useParams();
  if (!isUuid(productId)) return <ProductNotFound />;
  return <EditProduct productId={productId} />;
}

function EditProduct({ productId }: { productId: string }) {
  const { t } = useI18n();
  const { business, can } = useBusinessAccess();
  const query = useProduct(business.id, productId, { canSeeCost: can("product_cost:read") });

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
  // Remount the form when a newer version is loaded (after "Reload" on a version conflict).
  return <EditForm key={query.data.version} product={query.data} onReload={() => query.refetch()} />;
}

function EditForm({ product, onReload }: { product: ProductResponse; onReload: () => Promise<unknown> }) {
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { business, can, canChange } = useBusinessAccess();
  const canSeeCost = can("product_cost:read");
  const cache = useProductsCache(business.id, { canSeeCost });
  const categoriesCache = useCategoriesCache(business.id);
  const businessCache = useBusinessCache();
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const detail = paths.product(business.id, product.id);

  const header = (
    <PageHeader
      title={t("page.productEdit.title")}
      description={product.name}
      actions={
        <Link to={detail} className={buttonClasses({ variant: "secondary" })}>
          <ArrowLeft className="size-3.5" aria-hidden />
          {t("common.back")}
        </Link>
      }
    />
  );

  if (!canChange("product:manage")) {
    return (
      <>
        {header}
        <Alert tone="warning" title={t("errors.BUSINESS_DEACTIVATED")} />
      </>
    );
  }

  return (
    <>
      {header}
      <p className="mb-4 max-w-[880px] text-[12px] text-fg-muted">{t("product.edit.description")}</p>
      <div className="max-w-[880px]">
        <ProductForm
          mode="edit"
          businessId={business.id}
          defaultValues={productFormValues(product)}
          currentCategory={product.category}
          canSeeCost={canSeeCost}
          currency={product.currency}
          submitLabel={t("common.save")}
          pending={pending}
          notice={
            <>
              {conflict ? (
                <Alert
                  tone="warning"
                  title={t("errors.VERSION_CONFLICT")}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        // Loads the newest version; the form remounts with it (keyed by version).
                        void onReload();
                      }}
                    >
                      {t("common.reload")}
                    </Button>
                  }
                />
              ) : null}
              {formError ? <ErrorAlert error={formError} /> : null}
            </>
          }
          onCancel={() => {
            void navigate(detail);
          }}
          onSubmit={async (values, setError) => {
            setFormError(null);
            const body = updateProductPayload(product, values, { canSeeCost });
            if (body === null) {
              toast.show({ tone: "info", title: t("product.noChanges") });
              return;
            }
            setPending(true);
            try {
              const saved = await updateProduct(business.id, product.id, body);
              await cache.productSaved(saved);
              toast.show({ tone: "success", title: t("product.saved") });
              void navigate(detail, { replace: true });
            } catch (error) {
              const apiError = toApiError(error);
              if (apiError.code === "VERSION_CONFLICT") {
                // Never overwrite the newer data: the user reloads and re-applies the change.
                setConflict(true);
                return;
              }
              if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(business.id);
              if (apiError.code === "NOT_FOUND") void cache.productChanged(product.id);
              if (apiError.code === "CATEGORY_DEACTIVATED" || apiError.code === "CATEGORY_NOT_FOUND") {
                void categoriesCache.categoriesChanged();
              }
              // `field: "request"` (a required field cleared) is not a form field → form-level alert.
              if (!applyMappedApiFieldErrors(apiError, setError, productFieldPath)) setFormError(apiError);
            } finally {
              setPending(false);
            }
          }}
        />
      </div>
    </>
  );
}
