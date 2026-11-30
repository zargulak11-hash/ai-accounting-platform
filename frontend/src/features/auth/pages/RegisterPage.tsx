import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { AuthCard } from "@/components/layout/AuthCard";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

import { register as registerAccount, useStartSession } from "../api";
import { registerSchema, type RegisterForm, type RegisterValues } from "../schemas";

/**
 * POST /auth/register → 201, signed in immediately (no business yet → "Create a business").
 * Errors: 409 PHONE_ALREADY_REGISTERED (phone), 422 WEAK_PASSWORD (password), 422 field errors.
 * "Repeat password" is checked here only and never sent.
 */
export function RegisterPage() {
  const { t, language } = useI18n();
  const location = useLocation();
  const startSession = useStartSession();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterForm, unknown, RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: "", phone: "", password: "", password_repeat: "" },
  });

  const mutation = useMutation({
    mutationFn: registerAccount,
    onSuccess: startSession,
    onError: (error) => {
      const apiError = toApiError(error);
      if (!applyApiFieldErrors(apiError, setError, ["full_name", "phone", "password"])) setFormError(apiError);
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // Only documented fields; the interface language becomes the account's preferred language.
    mutation.mutate({
      phone: values.phone,
      password: values.password,
      full_name: values.full_name,
      preferred_language: language,
    });
  });

  return (
    <AuthCard
      title={t("page.register.title")}
      description={t("auth.register.description")}
      footer={
        <p>
          {t("auth.register.haveAccount")}{" "}
          <Link
            to={paths.login}
            state={location.state as unknown}
            className={buttonClasses({ variant: "link", size: "inline" })}
          >
            {t("auth.register.signIn")}
          </Link>
        </p>
      }
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
        {formError ? <ErrorAlert error={formError} /> : null}
        <FormField label={t("field.fullName")} error={errors.full_name?.message}>
          {(control) => <Input {...control} autoComplete="name" autoFocus {...register("full_name")} />}
        </FormField>
        <FormField label={t("field.phone")} error={errors.phone?.message}>
          {(control) => <PhoneInput {...control} autoComplete="username" {...register("phone")} />}
        </FormField>
        <FormField label={t("field.password")} hint={t("validation.password.hint")} error={errors.password?.message}>
          {(control) => <PasswordInput {...control} autoComplete="new-password" {...register("password")} />}
        </FormField>
        <FormField label={t("field.passwordRepeat")} error={errors.password_repeat?.message}>
          {(control) => <PasswordInput {...control} autoComplete="new-password" {...register("password_repeat")} />}
        </FormField>
        <Button type="submit" fullWidth size="lg" loading={mutation.isPending}>
          {t("auth.register.submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
