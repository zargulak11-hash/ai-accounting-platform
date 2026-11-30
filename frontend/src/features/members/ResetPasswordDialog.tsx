import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";

import { applyApiFieldErrors } from "@/components/forms/api-form-errors";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { useToast } from "@/components/ui/toast-context";
import { useBusinessCache } from "@/features/business/api";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { MemberResponse } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";
import { generateTemporaryPassword } from "@/lib/security/temporary-password";

import { resetMemberPassword, useMembersCache } from "./api";
import { PasswordReveal } from "./PasswordReveal";
import { resetPasswordSchema, type ResetPasswordForm } from "./schemas";
import { TemporaryPasswordInput } from "./TemporaryPasswordInput";

/**
 * POST /businesses/{id}/members/{member_id}/reset-password { temporary_password } → 200.
 * The seller is signed out everywhere and must set a new password at next sign-in.
 * Errors: 409 MEMBER_HAS_OTHER_BUSINESSES, 422 WEAK_PASSWORD, 409 OWNER_MEMBER_IMMUTABLE,
 * 404 (member gone), 409 BUSINESS_DEACTIVATED.
 */
export function ResetPasswordDialog({
  businessId,
  member,
  onClose,
}: {
  businessId: string;
  member: MemberResponse | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const membersCache = useMembersCache(businessId);
  const businessCache = useBusinessCache();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [visible, setVisible] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const schema = useMemo(() => resetPasswordSchema(member?.phone ?? ""), [member?.phone]);
  const { register, handleSubmit, setError, setValue, reset, formState } = useForm<ResetPasswordForm>({
    resolver: zodResolver(schema),
    defaultValues: { temporary_password: "" },
  });
  const { errors } = formState;

  const close = () => {
    reset({ temporary_password: "" });
    setRevealed(null);
    setVisible(false);
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!member) return;
    setFormError(null);
    setPending(true);
    try {
      const updated = await resetMemberPassword(businessId, member.id, values.temporary_password);
      setRevealed(values.temporary_password);
      reset({ temporary_password: "" });
      setVisible(false);
      toast.show({ tone: "success", title: t("staff.reset.done", { name: updated.full_name }) });
      void membersCache.memberChanged(updated);
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === "BUSINESS_DEACTIVATED") void businessCache.businessChanged(businessId);
      if (apiError.code === "NOT_FOUND") void membersCache.membersChanged();
      if (!applyApiFieldErrors(apiError, setError, ["temporary_password"])) setFormError(apiError);
    } finally {
      setPending(false);
    }
  });

  const name = member?.full_name ?? "";
  return (
    <Dialog
      open={member !== null}
      onClose={close}
      dismissible={!pending}
      title={revealed ? t("staff.reveal.title", { name }) : t("staff.reset.title", { name })}
      description={revealed ? undefined : t("staff.reset.description", { name })}
    >
      {revealed ? (
        <PasswordReveal password={revealed} onDone={close} />
      ) : (
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-5">
          {formError ? (
            <div className="space-y-2">
              <ErrorAlert error={formError} />
              {formError.code === "MEMBER_HAS_OTHER_BUSINESSES" ? (
                <p className="text-[12px] font-medium text-fg-muted">{t("staff.reset.otherBusinessesHelp")}</p>
              ) : null}
            </div>
          ) : null}
          <FormField
            label={t("staff.field.temporaryPassword")}
            hint={t("staff.field.temporaryPasswordHint")}
            error={errors.temporary_password?.message}
          >
            {(control) => (
              <TemporaryPasswordInput
                autoFocus
                control={control}
                registration={register("temporary_password")}
                visible={visible}
                onToggleVisible={() => {
                  setVisible((v) => !v);
                }}
                onGenerate={() => {
                  setValue("temporary_password", generateTemporaryPassword(member?.phone), {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                  setVisible(true);
                }}
              />
            )}
          </FormField>
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {t("staff.reset.submit")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
