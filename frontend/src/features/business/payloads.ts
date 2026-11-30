/**
 * Request bodies built strictly from the documented fields (unknown fields → 422 on the backend).
 */
import type {
  BusinessCreateRequest,
  BusinessResponse,
  BusinessSettingsResponse,
  BusinessSettingsUpdateRequest,
  BusinessUpdateRequest,
} from "@/lib/api/types";

import {
  OPTIONAL_PROFILE_FIELDS,
  PROFILE_FIELDS,
  type BusinessProfileValues,
  type CreateBusinessValues,
  type SettingsForm,
} from "./schemas";

type ProfileField = (typeof PROFILE_FIELDS)[number];

/** POST /businesses: name + settings always; optional profile fields only when filled in. */
export function createPayload(values: CreateBusinessValues): BusinessCreateRequest {
  const body: BusinessCreateRequest = {
    name: values.name,
    country_code: values.country_code,
    base_currency: values.base_currency,
    timezone: values.timezone,
    language: values.language,
    date_format: values.date_format,
  };
  for (const field of OPTIONAL_PROFILE_FIELDS) {
    if (field === "country_code") continue;
    const value = values[field];
    if (value !== "") body[field] = value;
  }
  return body;
}

/** The form's view of a stored business (null → ""). */
export function profileFormValues(business: BusinessResponse): Record<ProfileField, string> {
  return {
    name: business.name,
    legal_name: business.legal_name ?? "",
    registration_number: business.registration_number ?? "",
    tax_identification_number: business.tax_identification_number ?? "",
    country_code: business.country_code,
    city: business.city ?? "",
    address: business.address ?? "",
    phone: business.phone ?? "",
    email: business.email ?? "",
    website: business.website ?? "",
    logo_url: business.logo_url ?? "",
  };
}

/**
 * PATCH /businesses/{id}: only fields whose value differs from the stored one; an emptied optional
 * field is sent as null (clears it). Always carries the BUSINESS version for optimistic locking.
 * Returns null when nothing changed.
 */
export function updatePayload(business: BusinessResponse, values: BusinessProfileValues): BusinessUpdateRequest | null {
  const stored = profileFormValues(business);
  const body: BusinessUpdateRequest = {};
  let changed = false;
  for (const field of PROFILE_FIELDS) {
    const value = values[field];
    if (value === stored[field]) continue;
    if (field === "email" && value.toLowerCase() === stored.email.toLowerCase()) continue;
    changed = true;
    if (field === "name" || field === "country_code") body[field] = value;
    else body[field] = value === "" ? null : value;
  }
  return changed ? { ...body, version: business.version } : null;
}

/** PATCH /businesses/{id}/settings: changed values only + the SETTINGS version (separate from the business). */
export function settingsPayload(
  settings: BusinessSettingsResponse,
  values: SettingsForm,
): BusinessSettingsUpdateRequest | null {
  const body: BusinessSettingsUpdateRequest = {};
  if (values.base_currency !== settings.base_currency) body.base_currency = values.base_currency;
  if (values.timezone !== settings.timezone) body.timezone = values.timezone;
  if (values.language !== settings.language) body.language = values.language;
  if (values.date_format !== settings.date_format) body.date_format = values.date_format;
  return Object.keys(body).length > 0 ? { ...body, version: settings.version } : null;
}
