import type { MeResponse } from "@/lib/api/types";

import { paths } from "./paths";

/**
 * Start page decision from GET /me (contract §2.1):
 * exactly one usable business → open it; no memberships at all → create one; otherwise → picker
 * (several businesses, or only deactivated ones — the picker explains those).
 */
export function startPathFor(me: MeResponse): string {
  const usable = me.businesses.filter((m) => m.status === "active" && m.business_status === "active");
  const [only] = usable;
  if (usable.length === 1 && only) return paths.business(only.business_id);
  if (me.businesses.length === 0) return paths.newBusiness;
  return paths.businesses;
}
