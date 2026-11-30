import type { BusinessListParams } from "@/lib/api/types";

/** TanStack Query keys. Everything is cleared when the session ends. */
export const queryKeys = {
  me: ["me"] as const,
  businesses: {
    all: ["businesses"] as const,
    lists: ["businesses", "list"] as const,
    list: (params: BusinessListParams) => ["businesses", "list", params] as const,
    /** Prefix of a business's detail, settings and members. */
    detail: (businessId: string) => ["businesses", businessId] as const,
    settings: (businessId: string) => ["businesses", businessId, "settings"] as const,
    members: (businessId: string) => ["businesses", businessId, "members"] as const,
  },
};
