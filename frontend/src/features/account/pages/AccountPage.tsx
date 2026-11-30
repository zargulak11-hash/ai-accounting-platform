import { LoadFailedState } from "@/components/layout/StatusStates";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageSpinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/toast-context";
import { ChangePasswordForm } from "@/features/auth/ChangePasswordForm";
import { SignOutButton } from "@/features/auth/SignOutButton";
import { useI18n } from "@/lib/i18n/context";

import { useMe } from "../api";
import { ProfileForm } from "../ProfileForm";

/** My account: profile (GET/PATCH /me), password change (POST /me/change-password), sign out. */
export function AccountPage() {
  const { t } = useI18n();
  const toast = useToast();
  const me = useMe();

  if (me.isPending) return <PageSpinner label={t("common.loading")} />;
  if (me.isError) {
    return (
      <LoadFailedState
        error={me.error}
        onRetry={() => {
          void me.refetch();
        }}
      />
    );
  }

  return (
    <>
      <PageHeader
        title={t("page.account.title")}
        description={`${me.data.full_name} · ${me.data.phone}`}
        actions={<SignOutButton />}
      />
      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-2">
        <Card aria-labelledby="account-profile-title">
          <CardHeader
            titleId="account-profile-title"
            title={t("account.profile.title")}
            description={t("account.profile.description")}
          />
          <div className="px-6 pt-5 pb-6">
            <ProfileForm me={me.data} />
          </div>
        </Card>
        <Card className="self-start" aria-labelledby="account-password-title">
          <CardHeader
            titleId="account-password-title"
            title={t("account.password.title")}
            description={t("account.password.description")}
          />
          <div className="px-6 pt-5 pb-6">
            <ChangePasswordForm
              mode="regular"
              phone={me.data.phone}
              onChanged={() => {
                toast.show({ tone: "success", title: t("account.password.saved") });
              }}
            />
          </div>
        </Card>
      </div>
    </>
  );
}
