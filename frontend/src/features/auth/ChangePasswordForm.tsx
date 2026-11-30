import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";

import { changePassword } from "./api";
import { changePasswordSchema, type ChangePasswordForm as FormValues } from "./schemas";

/**
 * POST /me/change-password { current_password, new_password } → 204.
 * Used for the forced change (current = temporary password, `mode="forced"`) and the regular change.
 * Errors: 422 INVALID_CURRENT_PASSWORD (current_password), 422 WEAK_PASSWORD (new_password).
 * The backend keeps this session, signs out other devices and returns no new tokens.
 */
export function ChangePasswordForm({
  phone,
  mode,
  onChanged,
}: {
  /** The user's phone (from /me), for the "not your phone number" rule. */
  phone: string | undefined;
  mode: "forced" | "regular";
  onChanged: () => unknown;
}) {
  const { t } = useI18n();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const schema = useMemo(() => changePasswordSchema(phone), [phone]);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", new_password: "", new_password_repeat: "" },
  });

  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: async () => {
      reset();
      await onChanged();
    },
    onError: (error) => {
      const apiError = toApiError(error);
      if (!applyApiFieldErrors(apiError, setError, ["current_password", "new_password"])) setFormError(apiError);
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // The repeat field is client-only and is not sent.
    mutation.mutate({ current_password: values.current_password, new_password: values.new_password });
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
      {formError ? <ErrorAlert error={formError} /> : null}
      <FormField
        label={t(mode === "forced" ? "field.temporaryPassword" : "field.currentPassword")}
        error={errors.current_password?.message}
      >
        {(control) => (
          <PasswordInput
            {...control}
            autoComplete="current-password"
            autoFocus={mode === "forced"}
            {...register("current_password")}
          />
        )}
      </FormField>
      <FormField label={t("field.newPassword")} hint={t("validation.password.hint")} error={errors.new_password?.message}>
        {(control) => <PasswordInput {...control} autoComplete="new-password" {...register("new_password")} />}
      </FormField>
      <FormField label={t("field.newPasswordRepeat")} error={errors.new_password_repeat?.message}>
        {(control) => <PasswordInput {...control} autoComplete="new-password" {...register("new_password_repeat")} />}
      </FormField>
      <Button type="submit" fullWidth={mode === "forced"} size={mode === "forced" ? "lg" : "md"} loading={mutation.isPending}>
        {t(mode === "forced" ? "auth.setPassword.submit" : "account.password.submit")}
      </Button>
    </form>
  );
}
