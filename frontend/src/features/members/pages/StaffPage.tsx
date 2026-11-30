import { KeyRound, Plus, UserCheck, UserX, Users } from "lucide-react";
import { useState } from "react";

import { LoadFailedState } from "@/components/layout/StatusStates";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { useMe } from "@/features/account/api";
import { useBusinessAccess } from "@/features/business/business-context";
import type { MemberResponse, MemberStatus } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";

import { AddSellerDialog } from "../AddSellerDialog";
import { useMembers } from "../api";
import { MemberStatusDialog } from "../MemberStatusDialog";
import { ResetPasswordDialog } from "../ResetPasswordDialog";

/**
 * Staff (owner only — the route is guarded by `member:read`, so sellers never mount this page and
 * never request staff data). Management actions need `member:manage` on an ACTIVE business; the
 * owner's own row never has actions (backend: OWNER_MEMBER_IMMUTABLE).
 */
export function StaffPage() {
  const { t } = useI18n();
  const { business, canChange } = useBusinessAccess();
  const members = useMembers(business.id, { enabled: true });
  const me = useMe();
  const canManage = canChange("member:manage");
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<MemberResponse | null>(null);
  const [statusChange, setStatusChange] = useState<{ member: MemberResponse; status: MemberStatus } | null>(null);

  const items = members.data?.items ?? [];
  const sellers = items.filter((member) => member.role === "seller");

  return (
    <>
      <PageHeader
        title={t("page.staff.title")}
        description={
          members.data
            ? t("staff.summary", {
                total: members.data.total,
                active: items.filter((member) => member.status === "active").length,
              })
            : business.name
        }
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setAdding(true);
              }}
              leadingIcon={<Plus className="size-3.5" strokeWidth={3} aria-hidden />}
            >
              {t("staff.add")}
            </Button>
          ) : null
        }
      />

      {members.isPending ? (
        <Card className="space-y-3 p-6" aria-hidden>
          <Skeleton className="h-[55px] w-full rounded-2xl" />
          <Skeleton className="h-[55px] w-full rounded-2xl" />
        </Card>
      ) : members.isError ? (
        <LoadFailedState
          error={members.error}
          onRetry={() => {
            void members.refetch();
          }}
        />
      ) : (
        <Card aria-labelledby="staff-table-title">
          <h2 id="staff-table-title" className="sr-only">
            {t("page.staff.title")}
          </h2>
          <Table className="min-w-[720px]">
            <THead>
              <tr>
                <TH>{t("staff.col.name")}</TH>
                <TH>{t("staff.col.phone")}</TH>
                <TH>{t("staff.col.role")}</TH>
                <TH>{t("staff.col.status")}</TH>
                <TH>{t("staff.col.password")}</TH>
                {canManage ? <TH className="text-right">{t("staff.col.actions")}</TH> : null}
              </tr>
            </THead>
            <TBody>
              {items.map((member) => {
                const isOwner = member.role === "owner";
                const active = member.status === "active";
                return (
                  <TR key={member.id}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar name={member.full_name} tone={isOwner ? "gold" : active ? "brand" : "neutral"} />
                        <div className="min-w-0">
                          <p className="truncate font-bold">{member.full_name}</p>
                          {member.user_id === me.data?.id ? (
                            <p className="text-[11px] font-medium text-fg-subtle">{t("staff.you")}</p>
                          ) : null}
                        </div>
                      </div>
                    </TD>
                    <TD className="text-fg-muted tabular whitespace-nowrap">{member.phone}</TD>
                    <TD>
                      <Badge size="sm" tone={isOwner ? "gold" : "neutral"}>
                        {t(isOwner ? "role.owner" : "role.seller")}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge size="sm" tone={active ? "brand" : "danger"} dot>
                        {t(active ? "status.active" : "status.deactivated")}
                      </Badge>
                    </TD>
                    <TD>
                      {member.must_change_password ? (
                        <Badge size="sm" tone="gold">
                          {t("staff.mustChange")}
                        </Badge>
                      ) : (
                        <span className="text-[12px] font-medium text-fg-subtle">{t("staff.passwordSet")}</span>
                      )}
                    </TD>
                    {canManage ? (
                      <TD className="text-right whitespace-nowrap">
                        {isOwner ? null : (
                          // Compact icon buttons (with tooltips) so the table fits the 1272 px layout.
                          <div className="inline-flex gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-[34px]"
                              aria-label={t("staff.action.resetFor", { name: member.full_name })}
                              title={t("staff.action.reset")}
                              onClick={() => {
                                setResetting(member);
                              }}
                            >
                              <KeyRound className="size-4" aria-hidden />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className={active ? "size-[34px] text-danger hover:text-danger" : "size-[34px] text-brand-500"}
                              aria-label={t(active ? "staff.action.deactivateFor" : "staff.action.activateFor", {
                                name: member.full_name,
                              })}
                              title={t(active ? "staff.action.deactivate" : "staff.action.activate")}
                              onClick={() => {
                                setStatusChange({ member, status: active ? "deactivated" : "active" });
                              }}
                            >
                              {active ? <UserX className="size-4" aria-hidden /> : <UserCheck className="size-4" aria-hidden />}
                            </Button>
                          </div>
                        )}
                      </TD>
                    ) : null}
                  </TR>
                );
              })}
            </TBody>
          </Table>
          {sellers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={t("staff.empty.title")}
              description={t("staff.empty.description")}
              className="border-t border-line"
            />
          ) : null}
        </Card>
      )}

      <AddSellerDialog
        businessId={business.id}
        open={adding}
        onClose={() => {
          setAdding(false);
        }}
      />
      <ResetPasswordDialog
        businessId={business.id}
        member={resetting}
        onClose={() => {
          setResetting(null);
        }}
      />
      <MemberStatusDialog
        businessId={business.id}
        change={statusChange}
        onClose={() => {
          setStatusChange(null);
        }}
      />
    </>
  );
}
