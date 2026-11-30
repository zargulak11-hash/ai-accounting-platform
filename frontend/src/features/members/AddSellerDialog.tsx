import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { toApiError, type ApiError } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n/context";
import { LANGUAGE_NAMES, LANGUAGES } from "@/lib/i18n/translate";
import { generateTemporaryPassword } from "@/lib/security/temporary-password";
import { normalizeLoginPhone } from "@/lib/validation/phone";

import { createSeller, useMembersCache } from "./api";
import { PasswordReveal } from "./PasswordReveal";
import { sellerSchema, type SellerForm, type SellerValues } from "./schemas";
import { TemporaryPasswordInput } from "./TemporaryPasswordInput";

const FIELDS = ["full_name", "phone", "preferred_language", "temporary_password"] as const;
const EMPTY: SellerForm = { full_name: "", phone: "", preferred_language: "tg", temporary_password: "" };

/**
 * POST /businesses/{id}/members { phone, full_name, temporary_password, preferred_language } → 201.
 * Errors: 409 PHONE_ALREADY_REGISTERED (phone), 422 WEAK_PASSWORD (temporary_password), 409 BUSINESS_DEACTIVATED.
 * After success the submitted password is shown once (the backend never returns it), then discarded.
 */
export function AddSellerDialog({ businessId, open, onClose }: { businessId: string; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const membersCache = useMembersCache(businessId);
  const businessCache = useBusinessCache();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [visible, setVisible] = useState(false);
  const [revealed, setRevealed] = useState<{ password: string; name: string } | null>(null);
  const { register, handleSubmit, setError, setValue, getValues, reset, formState } = useForm<
    SellerForm,
    unknown,
    SellerValues
  >({ resolver: zodResolver(sellerSchema), defaultValues: EMPTY });
  const { errors } = formState;

  /** Wipes every trace of the password from this dialog's state. */
  const close = () => {
    reset(EMPTY);
    setRevealed(null);
    setVisible(false);
    setFormError(null);
    onClose();
  };

  const generate = () => {
    const phone = normalizeLoginPhone(getValues("phone"));
    setValue("temporary_password", generateTemporaryPassword(phone), { shouldDirty: true, shouldValidate: true });
    setVisible(true);
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setPending(true);
    try {
      const member = await createSeller(businessId, {
        phone: values.phone,
        full_name: values.full_name,
        temporary_password: values.temporary_password,
        preferred_language: values.preferred_language,
      });
      setRevealed({ password: values.temporary_password, name: member.full_name });
      reset(EMPTY);
      setVisible(false);
      toast.show({ tone: "success", title: t("staff.added", { name: member.full_name }) });
      void membersCache.membersChanged();
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(businessId);
      if (!applyApiFieldErrors(apiError, setError, FIELDS)) setFormError(apiError);
    } finally {
      setPending(false);
    }
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!pending}
      title={revealed ? t("staff.reveal.title", { name: revealed.name }) : t("staff.add.title")}
      description={revealed ? undefined : t("staff.add.description")}
    >
      {revealed ? (
        <PasswordReveal password={revealed.password} onDone={close} />
      ) : (
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
          {formError ? <ErrorAlert error={formError} /> : null}
          <FormField label={t("field.fullName")} error={errors.full_name?.message}>
            {(control) => <Input {...control} autoComplete="off" data-autofocus="" {...register("full_name")} />}
          </FormField>
          <FormField label={t("field.phone")} error={errors.phone?.message}>
            {(control) => <PhoneInput {...control} autoComplete="off" {...register("phone")} />}
          </FormField>
          <FormField label={t("staff.field.language")} error={errors.preferred_language?.message}>
            {(control) => (
              <Select
                {...control}
                options={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
                {...register("preferred_language")}
              />
            )}
          </FormField>
          <FormField
            label={t("staff.field.temporaryPassword")}
            hint={t("staff.field.temporaryPasswordHint")}
            error={errors.temporary_password?.message}
          >
            {(control) => (
              <TemporaryPasswordInput
                control={control}
                registration={register("temporary_password")}
                visible={visible}
                onToggleVisible={() => {
                  setVisible((v) => !v);
                }}
                onGenerate={generate}
              />
            )}
          </FormField>
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {t("staff.add.submit")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
