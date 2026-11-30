import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { DetailRow } from "@/components/ui/DetailRow";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/toast-context";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { BusinessResponse } from "@/lib/api/types";
import { countryName } from "@/lib/format/date";
import { useI18n } from "@/lib/i18n/context";
import { queryKeys } from "@/lib/query-keys";

import { updateBusiness, useBusinessCache } from "../api";
import { useBusinessAccess } from "../business-context";
import { BusinessProfileFields } from "../BusinessProfileFields";
import { profileFormValues, updatePayload } from "../payloads";
import { businessProfileSchema, PROFILE_FIELDS, type BusinessProfileForm, type BusinessProfileValues } from "../schemas";

/**
 * Business profile: everyone with business:read sees it; the owner (business:update) edits it while the
 * business is active. PATCH /businesses/{id} sends only changed fields + the BUSINESS version.
 */
export function ProfilePage() {
  const { t } = useI18n();
  const { business, can, canChange } = useBusinessAccess();
  const [editing, setEditing] = useState(false);
  const isEditing = editing && canChange("business:update");

  return (
    <>
      <PageHeader
        title={t("page.profile.title")}
        description={business.name}
        actions={
          canChange("business:update") && !isEditing ? (
            <Button
              variant="secondary"
              leadingIcon={<Pencil className="size-4" aria-hidden />}
              onClick={() => {
                setEditing(true);
              }}
            >
              {t("profile.edit")}
            </Button>
          ) : null
        }
      />
      {isEditing ? (
        <ProfileEditor
          business={business}
          onDone={() => {
            setEditing(false);
          }}
        />
      ) : (
        <ProfileView business={business} showOwnerNote={!can("business:update")} />
      )}
    </>
  );
}

function ProfileView({ business, showOwnerNote }: { business: BusinessResponse; showOwnerNote: boolean }) {
  const { t, language } = useI18n();
  const notSet = t("overview.contacts.notSet");
  return (
    <div className="space-y-[18px]">
      {showOwnerNote ? <Alert tone="info">{t("profile.ownerOnly")}</Alert> : null}
      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-2">
        <Card aria-labelledby="profile-identity">
          <CardHeader titleId="profile-identity" title={t("profile.identity")} />
          <dl className="space-y-3 px-6 pt-[15px] pb-6">
            <DetailRow label={t("business.field.name")} value={business.name} emptyText={notSet} />
            <DetailRow label={t("business.field.legalName")} value={business.legal_name} emptyText={notSet} />
            <DetailRow label={t("business.field.taxId")} value={business.tax_identification_number} emptyText={notSet} />
            <DetailRow
              label={t("business.field.registrationNumber")}
              value={business.registration_number}
              emptyText={notSet}
            />
            <DetailRow
              label={t("business.field.country")}
              value={`${countryName(business.country_code, language)} (${business.country_code})`}
              emptyText={notSet}
            />
          </dl>
        </Card>
        <Card aria-labelledby="profile-contacts">
          <CardHeader titleId="profile-contacts" title={t("profile.contacts")} />
          <dl className="space-y-3 px-6 pt-[15px] pb-6">
            <DetailRow label={t("business.field.city")} value={business.city} emptyText={notSet} />
            <DetailRow label={t("business.field.address")} value={business.address} emptyText={notSet} />
            <DetailRow label={t("business.field.phone")} value={business.phone} emptyText={notSet} />
            <DetailRow label={t("business.field.email")} value={business.email} emptyText={notSet} />
            <DetailRow
              label={t("business.field.website")}
              value={
                business.website ? (
                  <a
                    href={business.website}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="text-brand-500 hover:text-brand-300"
                  >
                    {business.website}
                  </a>
                ) : null
              }
              emptyText={notSet}
            />
            <DetailRow
              label={t("business.field.logoUrl")}
              value={
                business.logo_url ? (
                  <img
                    src={business.logo_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="size-9 rounded-lg bg-surface-inset object-contain"
                  />
                ) : null
              }
              emptyText={notSet}
            />
          </dl>
        </Card>
      </div>
    </div>
  );
}

function ProfileEditor({ business, onDone }: { business: BusinessResponse; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const cache = useBusinessCache();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [conflict, setConflict] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<BusinessProfileForm, unknown, BusinessProfileValues>({
    resolver: zodResolver(businessProfileSchema),
    defaultValues: profileFormValues(business),
  });

  const mutation = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof updatePayload>>) => updateBusiness(business.id, body),
    onSuccess: async (updated) => {
      await cache.businessSaved(updated);
      toast.show({ tone: "success", title: t("profile.saved") });
      onDone();
    },
    onError: async (error) => {
      const apiError = toApiError(error);
      if (apiError.code === "VERSION_CONFLICT") {
        setConflict(true);
        return;
      }
      if (apiError.code === "BUSINESS_DEACTIVATED") {
        // Someone deactivated it meanwhile: reload → the page becomes read-only with the banner.
        await cache.businessChanged(business.id);
        return;
      }
      if (!applyApiFieldErrors(apiError, setError, PROFILE_FIELDS)) setFormError(apiError);
    },
  });

  /** Fetch the latest business and show it in the form (local edits are dropped, as the message says). */
  const reloadLatest = async () => {
    await cache.businessChanged(business.id);
    const latest = queryClient.getQueryData<BusinessResponse>(queryKeys.businesses.detail(business.id));
    if (latest) reset(profileFormValues(latest));
    setConflict(false);
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    setConflict(false);
    const body = updatePayload(business, values);
    if (body === null) {
      toast.show({ tone: "info", title: t("profile.noChanges") });
      onDone();
      return;
    }
    mutation.mutate(body);
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="max-w-3xl space-y-[18px]">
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
      <Card className="space-y-5 px-6 pt-6 pb-6">
        <FormField label={t("business.field.name")} error={errors.name?.message}>
          {(control) => <Input {...control} autoComplete="organization" {...register("name")} />}
        </FormField>
        <BusinessProfileFields register={register} errors={errors} currentCountry={business.country_code} />
      </Card>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
