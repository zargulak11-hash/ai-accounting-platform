import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/toast-context";
import { profileSchema, type ProfileForm as FormValues, type ProfileValues } from "@/features/auth/schemas";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { MeResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { LANGUAGE_NAMES, LANGUAGES } from "@/lib/i18n/translate";
import { queryKeys } from "@/lib/query-keys";

import { updateMe } from "./api";
import { profileChanges } from "./profile-changes";

export function ProfileForm({ me }: { me: MeResponse }) {
  const { t, setLanguage } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const toForm = (user: MeResponse): FormValues => ({
    full_name: user.full_name,
    email: user.email ?? "",
    preferred_language: user.preferred_language,
  });
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues, unknown, ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: toForm(me) });

  const mutation = useMutation({
    mutationFn: updateMe,
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.me, updated);
      // Approved: the language saved in My account also becomes the interface language.
      setLanguage(updated.preferred_language);
      reset(toForm(updated));
      toast.show({ tone: "success", title: t("account.profile.saved") });
    },
    onError: (error) => {
      const apiError = toApiError(error);
      if (!applyApiFieldErrors(apiError, setError, ["full_name", "email", "preferred_language"])) {
        setFormError(apiError);
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const changes = profileChanges(me, values);
    if (Object.keys(changes).length === 0) {
      reset(toForm(me));
      return;
    }
    mutation.mutate(changes);
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
      {formError ? <ErrorAlert error={formError} /> : null}
      <FormField label={t("field.fullName")} error={errors.full_name?.message}>
        {(control) => <Input {...control} autoComplete="name" {...register("full_name")} />}
      </FormField>
      <FormField label={t("field.phone")} hint={t("field.phoneReadOnly")}>
        {(control) => <Input {...control} value={me.phone} readOnly className="tabular text-fg-muted" />}
      </FormField>
      <FormField label={t("field.email")} optional error={errors.email?.message}>
        {(control) => <Input {...control} type="email" autoComplete="email" {...register("email")} />}
      </FormField>
      <FormField label={t("field.language")} error={errors.preferred_language?.message}>
        {(control) => (
          <Select
            {...control}
            options={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
            {...register("preferred_language")}
          />
        )}
      </FormField>
      <Button type="submit" loading={mutation.isPending} disabled={!isDirty}>
        {t("common.save")}
      </Button>
    </form>
  );
}
