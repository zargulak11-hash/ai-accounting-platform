import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { applyMappedApiFieldErrors } from "@/components/forms/mapped-form-errors";
import { FormField } from "@/components/forms/FormField";
import { LoadFailedState } from "@/components/layout/StatusStates";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DetailRow } from "@/components/ui/DetailRow";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/toast-context";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { BusinessSettingsResponse } from "@/lib/api/types";
import { formatBusinessDate } from "@/lib/format/date";
import { useI18n } from "@/lib/i18n/context";
import { LANGUAGE_NAMES } from "@/lib/i18n/translate";
import { queryKeys } from "@/lib/query-keys";

import { deactivateBusiness, updateBusinessSettings, useBusinessCache, useBusinessSettings } from "../api";
import { useBusinessAccess } from "../business-context";
import { settingsPayload } from "../payloads";
import { confirmationMatches, settingsSchema, type SettingsForm } from "../schemas";
import { SettingsFields } from "../SettingsFields";

const SETTINGS_FIELDS = ["base_currency", "timezone", "language", "date_format"] as const;

/** Today's date in the chosen format and time zone ("" if the browser does not know the zone). */
function safeExample(dateFormat: string, timezone: string): string {
  try {
    return formatBusinessDate(new Date().toISOString(), dateFormat, timezone);
  } catch {
    return "";
  }
}

/**
 * Business settings (GET/PATCH /businesses/{id}/settings — the settings have their OWN `version`)
 * and the owner's danger zone (DELETE /businesses/{id}?confirm_name=…). Restoring is offered by the
 * deactivated-business banner shown on every page.
 */
export function SettingsPage() {
  const { t } = useI18n();
  const { business, can, canChange } = useBusinessAccess();
  const settings = useBusinessSettings(business.id);

  return (
    <>
      <PageHeader title={t("page.settings.title")} description={business.name} />
      <div className="max-w-3xl space-y-[18px]">
        {settings.isPending ? (
          <Card className="space-y-3 p-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-[55px] w-full rounded-2xl" />
            <Skeleton className="h-[55px] w-full rounded-2xl" />
          </Card>
        ) : settings.isError ? (
          <LoadFailedState
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : canChange("business_settings:update") ? (
          <SettingsEditor settings={settings.data} />
        ) : (
          <SettingsView settings={settings.data} showOwnerNote={!can("business_settings:update")} />
        )}
        {canChange("business:deactivate") ? <DeactivateCard /> : null}
      </div>
    </>
  );
}

function SettingsView({ settings, showOwnerNote }: { settings: BusinessSettingsResponse; showOwnerNote: boolean }) {
  const { t } = useI18n();
  const notSet = t("overview.contacts.notSet");
  return (
    <Card aria-labelledby="settings-regional">
      <CardHeader
        titleId="settings-regional"
        title={t("settings.regional.title")}
        description={t("settings.regional.description")}
      />
      <div className="space-y-3 px-6 pt-[15px] pb-6">
        {showOwnerNote ? <Alert tone="info">{t("settings.ownerOnly")}</Alert> : null}
        <dl className="space-y-3">
          <DetailRow label={t("business.field.currency")} value={settings.base_currency} emptyText={notSet} />
          <DetailRow label={t("business.field.timezone")} value={settings.timezone} emptyText={notSet} />
          <DetailRow label={t("business.field.language")} value={LANGUAGE_NAMES[settings.language]} emptyText={notSet} />
          <DetailRow label={t("business.field.dateFormat")} value={settings.date_format} emptyText={notSet} />
        </dl>
      </div>
    </Card>
  );
}

function SettingsEditor({ settings }: { settings: BusinessSettingsResponse }) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const cache = useBusinessCache();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [conflict, setConflict] = useState(false);
  const toForm = (s: BusinessSettingsResponse): SettingsForm => ({
    base_currency: s.base_currency,
    timezone: s.timezone,
    language: s.language,
    date_format: s.date_format,
  });
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<SettingsForm>({ resolver: zodResolver(settingsSchema), defaultValues: toForm(settings) });

  const mutation = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof settingsPayload>>) =>
      updateBusinessSettings(settings.business_id, body),
    onSuccess: async (saved) => {
      await cache.settingsSaved(saved);
      reset(toForm(saved));
      toast.show({ tone: "success", title: t("settings.saved") });
    },
    onError: async (error) => {
      const apiError = toApiError(error);
      if (apiError.code === "VERSION_CONFLICT") {
        setConflict(true);
        return;
      }
      if (apiError.code === "BUSINESS_DEACTIVATED") {
        await cache.businessChanged(settings.business_id);
        return;
      }
      // Module 02: 409 BASE_CURRENCY_LOCKED (field base_currency) shows its translated text on the currency field.
      const mapped = applyMappedApiFieldErrors(apiError, setError, (field) =>
        (SETTINGS_FIELDS as readonly string[]).includes(field) ? (field as (typeof SETTINGS_FIELDS)[number]) : null,
      );
      if (!mapped) setFormError(apiError);
    },
  });

  const reloadLatest = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.businesses.settings(settings.business_id) });
    const latest = queryClient.getQueryData<BusinessSettingsResponse>(
      queryKeys.businesses.settings(settings.business_id),
    );
    if (latest) reset(toForm(latest));
    setConflict(false);
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    setConflict(false);
    const body = settingsPayload(settings, values);
    if (body !== null) mutation.mutate(body);
  });

  const [dateFormat, timezone] = useWatch({ control, name: ["date_format", "timezone"] });
  const example = safeExample(dateFormat, timezone);

  return (
    <Card aria-labelledby="settings-regional">
      <CardHeader
        titleId="settings-regional"
        title={t("settings.regional.title")}
        description={t("settings.regional.description")}
      />
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5 px-6 pt-5 pb-6">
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
        <SettingsFields register={register} errors={errors} current={toForm(settings)} />
        {example ? <p className="text-[12px] font-medium text-fg-teal tabular">{t("settings.example", { date: example })}</p> : null}
        <Button type="submit" loading={mutation.isPending} disabled={!isDirty}>
          {t("common.save")}
        </Button>
      </form>
    </Card>
  );
}

function DeactivateCard() {
  const { t } = useI18n();
  const toast = useToast();
  const cache = useBusinessCache();
  const { business } = useBusinessAccess();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<ApiError | null>(null);

  const close = () => {
    setOpen(false);
    setTyped("");
    setFieldError(undefined);
    setFormError(null);
  };

  const mutation = useMutation({
    mutationFn: () => deactivateBusiness(business.id, typed),
    onSuccess: async () => {
      close();
      await cache.businessChanged(business.id);
      toast.show({ tone: "success", title: t("business.deactivate.done") });
    },
    onError: async (error) => {
      const apiError = toApiError(error);
      if (apiError.code === "CONFIRMATION_MISMATCH") {
        setFieldError(apiError.fieldErrors().confirm_name ?? apiError.message);
      } else if (apiError.code === "BUSINESS_ALREADY_DEACTIVATED") {
        close();
        await cache.businessChanged(business.id);
      } else {
        setFormError(apiError);
      }
    },
  });

  return (
    <Card aria-labelledby="danger-zone" className="border-danger/20">
      <CardHeader titleId="danger-zone" title={t("business.deactivate.title")} description={t("business.deactivate.description")} />
      <div className="px-6 pt-5 pb-6">
        <Button
          variant="danger"
          onClick={() => {
            setOpen(true);
          }}
        >
          {t("business.deactivate.action")}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onClose={close}
        onConfirm={() => {
          mutation.mutate();
        }}
        tone="danger"
        title={t("business.deactivate.confirmTitle", { name: business.name })}
        description={t("business.deactivate.description")}
        confirmLabel={t("business.deactivate.action")}
        loading={mutation.isPending}
        confirmDisabled={!confirmationMatches(typed, business.name)}
      >
        <div className="space-y-4">
          {formError ? <ErrorAlert error={formError} /> : null}
          <FormField
            label={t("business.deactivate.confirmLabel")}
            hint={t("business.deactivate.confirmHint", { name: business.name })}
            error={fieldError}
          >
            {(control) => (
              <Input
                {...control}
                value={typed}
                autoComplete="off"
                onChange={(event) => {
                  setTyped(event.target.value);
                  setFieldError(undefined);
                }}
              />
            )}
          </FormField>
        </div>
      </ConfirmDialog>
    </Card>
  );
}
