import type { ProfileValues } from "@/features/auth/schemas";
import type { MeResponse, UpdateMeRequest } from "@/lib/api/types";

/**
 * Only the fields the user actually changed (PATCH /me semantics).
 * An emptied email is sent as null (clears it). The backend stores emails lower-case, so compare that way.
 */
export function profileChanges(me: MeResponse, values: ProfileValues): UpdateMeRequest {
  const changes: UpdateMeRequest = {};
  if (values.full_name !== me.full_name) changes.full_name = values.full_name;
  const email = values.email === "" ? null : values.email;
  if ((email?.toLowerCase() ?? null) !== me.email) changes.email = email;
  if (values.preferred_language !== me.preferred_language) changes.preferred_language = values.preferred_language;
  return changes;
}
