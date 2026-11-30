import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/toast-context";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { DEFAULTS } from "@/lib/reference/reference-data";
import { paths } from "@/routes/paths";

import { createBusiness, useBusinessCache } from "../api";
import { BusinessProfileFields } from "../BusinessProfileFields";
import { createPayload } from "../payloads";
import {
  createBusinessSchema,
  OPTIONAL_PROFILE_FIELDS,
  type CreateBusinessForm,
  type CreateBusinessValues,
} from "../schemas";
import { SettingsFields } from "../SettingsFields";

const ALL_FIELDS = [
  "name",
  ...OPTIONAL_PROFILE_FIELDS,
  "base_currency",
  "timezone",
  "language",
  "date_format",
] as const;

/**
 * POST /businesses — only `name` is required; the caller becomes the owner.
 * Errors: 409 DUPLICATE_BUSINESS (tax_identification_number | registration_number), 422 field errors.
 */
export function CreateBusinessPage() {
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const cache = useBusinessCache();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CreateBusinessForm, unknown, CreateBusinessValues>({
    resolver: zodResolver(createBusinessSchema),
    defaultValues: {
      name: "",
      legal_name: "",
      registration_number: "",
      tax_identification_number: "",
      country_code: DEFAULTS.country,
      city: "",
      address: "",
      phone: "",
      email: "",
      website: "",
      logo_url: "",
      base_currency: DEFAULTS.currency,
      timezone: DEFAULTS.timezone,
      language: DEFAULTS.language,
      date_format: DEFAULTS.dateFormat,
    },
  });

  const openDetailsIfNeeded = (fields: readonly string[]) => {
    if (fields.some((field) => (OPTIONAL_PROFILE_FIELDS as readonly string[]).includes(field))) setDetailsOpen(true);
  };

  const mutation = useMutation({
    mutationFn: createBusiness,
    onSuccess: async (business) => {
      await cache.businessSaved(business);
      toast.show({ tone: "success", title: t("createBusiness.done") });
      void navigate(paths.business(business.id));
    },
    onError: (error) => {
      const apiError = toApiError(error);
      openDetailsIfNeeded(Object.keys(apiError.fieldErrors()));
      if (!applyApiFieldErrors(apiError, setError, ALL_FIELDS)) setFormError(apiError);
    },
  });

  const onSubmit = handleSubmit(
    (values) => {
      setFormError(null);
      mutation.mutate(createPayload(values));
    },
    (invalid) => {
      openDetailsIfNeeded(Object.keys(invalid));
    },
  );

  return (
    <>
      <PageHeader title={t("page.createBusiness.title")} description={t("createBusiness.description")} />
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="max-w-3xl space-y-[18px]">
        {formError ? <ErrorAlert error={formError} /> : null}
        <Card className="px-6 pt-6 pb-6">
          <FormField label={t("business.field.name")} error={errors.name?.message}>
            {(control) => <Input {...control} autoFocus autoComplete="organization" {...register("name")} />}
          </FormField>

          <button
            type="button"
            aria-expanded={detailsOpen}
            aria-controls="create-business-details"
            onClick={() => {
              setDetailsOpen((open) => !open);
            }}
            className="mt-5 flex items-center gap-2 text-[13px] font-bold text-brand-500 transition-colors hover:text-brand-300"
          >
            <ChevronDown className={`size-4 transition-transform ${detailsOpen ? "rotate-180" : ""}`} aria-hidden />
            {t("createBusiness.moreDetails")}
          </button>
          <div id="create-business-details" hidden={!detailsOpen} className="mt-5">
            <BusinessProfileFields register={register} errors={errors} />
          </div>
        </Card>

        <Card>
          <CardHeader title={t("createBusiness.settings")} description={t("createBusiness.settingsHint")} />
          <div className="px-6 pt-5 pb-6">
            <SettingsFields register={register} errors={errors} />
          </div>
        </Card>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link to={paths.businesses} className={buttonClasses({ variant: "secondary" })}>
            {t("common.cancel")}
          </Link>
          <Button type="submit" loading={mutation.isPending}>
            {t("createBusiness.submit")}
          </Button>
        </div>
      </form>
    </>
  );
}
