import { AuthCard } from "@/components/layout/AuthCard";
import { useToast } from "@/components/ui/toast-context";
import { useMe } from "@/features/account/api";
import { useI18n } from "@/lib/i18n/context";

import { useRefreshMe } from "../api";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { SignOutButton } from "../SignOutButton";

/**
 * Forced password change (BR-05). Reached when /me says `must_change_password: true` (new seller or
 * after an owner reset). Until it is done the backend answers 403 PASSWORD_CHANGE_REQUIRED elsewhere.
 * On success /me is reloaded; the guard then opens the start page.
 */
export function SetPasswordPage() {
  const { t } = useI18n();
  const toast = useToast();
  const me = useMe();
  const refreshMe = useRefreshMe();

  return (
    <AuthCard
      title={t("page.setPassword.title")}
      description={t("auth.setPassword.description")}
      footer={<SignOutButton appearance="ghost" className="-ml-3" />}
    >
      <ChangePasswordForm
        mode="forced"
        phone={me.data?.phone}
        onChanged={async () => {
          toast.show({ tone: "success", title: t("auth.setPassword.saved") });
          await refreshMe();
        }}
      />
    </AuthCard>
  );
}
