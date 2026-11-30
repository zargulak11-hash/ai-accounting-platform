import { Outlet } from "react-router";

import { ForbiddenState } from "@/components/layout/StatusStates";
import { useBusinessAccess } from "@/features/business/business-context";
import type { Permission } from "@/lib/api/types";

/** Hides pages the role cannot use (UI only; the backend answers 403 regardless). */
export function RequirePermission({ permission }: { permission: Permission }) {
  const { can } = useBusinessAccess();
  return can(permission) ? <Outlet /> : <ForbiddenState />;
}
