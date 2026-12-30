import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { applyMappedApiFieldErrors } from "@/components/forms/mapped-form-errors";
import { Alert } from "@/components/ui/Alert";
import { buttonClasses } from "@/components/ui/button-classes";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { useBusinessAccess } from "@/features/business/business-context";
import { useCategoriesCache } from "@/features/categories/api";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

import { createProduct, useProductsCache } from "../api";
import { createProductPayload, emptyProductForm } from "../payloads";
import { ProductForm } from "../ProductForm";
import { cleanBarcode, productFieldPath } from "../schemas";

/**
 * POST {b}/products → 201 product. `?barcode=` (from "Create product with this barcode" after a failed lookup)
 * pre-fills the first barcode row. Requires product:manage (route guard) and an active business.
 */
export function ProductCreatePage() {
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { business, can, canChange } = useBusinessAccess();
  const canSeeCost = can("product_cost:read");
  const cache = useProductsCache(business.id, { canSeeCost });
  const categoriesCache = useCategoriesCache(business.id);
  const businessCache = useBusinessCache();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const prefill = cleanBarcode(searchParams.get("barcode") ?? "") ?? undefined;
  const back = () => {
    void navigate(paths.products(business.id));
  };

  const header = (
    <PageHeader
      title={t("page.productNew.title")}
      description={t("product.create.description")}
      actions={
        <Link to={paths.products(business.id)} className={buttonClasses({ variant: "secondary" })}>
          <ArrowLeft className="size-3.5" aria-hidden />
          {t("product.backToList")}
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
      <div className="max-w-[880px]">
        <ProductForm
          mode="create"
          businessId={business.id}
          defaultValues={emptyProductForm(prefill)}
          currentCategory={null}
          canSeeCost={canSeeCost}
          currency={business.base_currency}
          submitLabel={t("product.create.submit")}
          pending={pending}
          notice={formError ? <ErrorAlert error={formError} /> : null}
          onCancel={back}
          onSubmit={async (values, setError) => {
            setFormError(null);
            setPending(true);
            try {
              const product = await createProduct(business.id, createProductPayload(values, { canSeeCost }));
              await cache.productSaved(product);
              toast.show({ tone: "success", title: t("product.created", { name: product.name }) });
              void navigate(paths.product(business.id, product.id), { replace: true });
            } catch (error) {
              const apiError = toApiError(error);
              if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(business.id);
              if (apiError.code === "CATEGORY_DEACTIVATED" || apiError.code === "CATEGORY_NOT_FOUND") {
                void categoriesCache.categoriesChanged();
              }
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
