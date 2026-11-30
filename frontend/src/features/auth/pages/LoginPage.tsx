import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { AuthCard } from "@/components/layout/AuthCard";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

import { login, useStartSession } from "../api";
import { loginSchema, type LoginForm, type LoginValues } from "../schemas";

/** POST /auth/login. Errors: 401 INVALID_CREDENTIALS, 429 ACCOUNT_TEMPORARILY_LOCKED, 422 field errors. */
export function LoginPage() {
  const { t } = useI18n();
  const location = useLocation();
  const startSession = useStartSession();
  const [formError, setFormError] = useState<ApiError | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginForm, unknown, LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { phone: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: startSession,
    onError: (error) => {
      const apiError = toApiError(error);
      if (!applyApiFieldErrors(apiError, setError, ["phone", "password"])) setFormError(apiError);
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    mutation.mutate({ phone: values.phone, password: values.password });
  });

  return (
    <AuthCard
      title={t("page.login.title")}
      description={t("auth.login.description")}
      footer={
        <p>
          {t("auth.login.noAccount")}{" "}
          <Link
            to={paths.register}
            state={location.state as unknown}
            className={buttonClasses({ variant: "link", size: "inline" })}
          >
            {t("auth.login.createAccount")}
          </Link>
        </p>
      }
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
        {formError ? <ErrorAlert error={formError} /> : null}
        <FormField label={t("field.phone")} error={errors.phone?.message}>
          {(control) => (
            <PhoneInput
              {...control}
              autoComplete="username"
              autoFocus
              {...register("phone")}
            />
          )}
        </FormField>
        <FormField label={t("field.password")} error={errors.password?.message}>
          {(control) => <PasswordInput {...control} autoComplete="current-password" {...register("password")} />}
        </FormField>
        <Button type="submit" fullWidth size="lg" loading={mutation.isPending}>
          {t("auth.login.submit")}
        </Button>
        <p className="flex items-start gap-2 text-[12px] leading-4 font-medium text-fg-subtle">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          {t("auth.login.sellerHint")}
        </p>
      </form>
    </AuthCard>
  );
}
