import { createContext, useContext } from "react";

import type { BusinessResponse, Permission } from "@/lib/api/types";

export interface BusinessAccess {
  business: BusinessResponse;
  /**
   * UI hint only: hides actions the role cannot perform (from `my_permissions`).
   * The backend enforces every permission and tenant boundary regardless.
   */
  can: (permission: Permission) => boolean;
  /** A deactivated business is read-only: every write returns 409 BUSINESS_DEACTIVATED. */
  isReadOnly: boolean;
  /** `can(permission)` and the business accepts changes (is active). */
  canChange: (permission: Permission) => boolean;
}

export const BusinessContext = createContext<BusinessAccess | null>(null);

export function useBusinessAccess(): BusinessAccess {
  const value = useContext(BusinessContext);
  if (value === null) throw new Error("useBusinessAccess must be used inside a business route.");
  return value;
}

export function createBusinessAccess(business: BusinessResponse): BusinessAccess {
  const granted = new Set<Permission>(business.my_permissions);
  const isReadOnly = business.status !== "active";
  return {
    business,
    can: (permission) => granted.has(permission),
    isReadOnly,
    canChange: (permission) => !isReadOnly && granted.has(permission),
  };
}
