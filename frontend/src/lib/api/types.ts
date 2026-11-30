/**
 * FINLEDIQ Mini — Module 01 API contract types.
 *
 * Source of truth: backend/app/schemas/{auth,business,member,common}.py on commit 6b48899
 * (docs/api/mini-module-01-business-account-access.md). Do not add fields the backend does not send.
 * IDs are UUID strings; timestamps are ISO-8601 UTC strings.
 */

export type Uuid = string;
export type IsoDateTime = string;

export type Language = "tg" | "ru" | "en";
export type DateFormat = "DD.MM.YYYY" | "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";
export type BusinessStatus = "active" | "deactivated";
export type MemberStatus = "active" | "deactivated";
/** Backend sends `role` as a plain string; Module 01 only produces these two values. */
export type MemberRole = "owner" | "seller";

export type Permission =
  | "business:read"
  | "business:update"
  | "business_settings:update"
  | "business:deactivate"
  | "business:restore"
  | "member:read"
  | "member:manage";

// ----------------------------------------------------------------------------- errors

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
    request_id: string | null;
  };
}

// ----------------------------------------------------------------------------- auth

export interface RegisterRequest {
  phone: string;
  password: string;
  full_name: string;
  preferred_language?: Language;
}

export interface LoginRequest {
  phone: string;
  password: string;
}

export interface RefreshRequest {
  refresh_token: string;
}

export type LogoutRequest = RefreshRequest;

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

/** Partial update; `email` may be cleared with null or "". */
export interface UpdateMeRequest {
  full_name?: string;
  email?: string | null;
  preferred_language?: Language;
}

export interface UserResponse {
  id: Uuid;
  phone: string;
  full_name: string;
  email: string | null;
  preferred_language: Language;
  must_change_password: boolean;
  created_at: IsoDateTime;
}

export interface TokenPair {
  token_type: string;
  access_token: string;
  /** Seconds until the access token expires. */
  access_token_expires_in: number;
  refresh_token: string;
  refresh_token_expires_at: IsoDateTime;
}

export interface AuthResponse {
  user: UserResponse;
  tokens: TokenPair;
}

export interface MyBusinessMembership {
  business_id: Uuid;
  business_name: string;
  business_status: BusinessStatus;
  role: MemberRole;
  status: MemberStatus;
}

export interface MeResponse extends UserResponse {
  businesses: MyBusinessMembership[];
}

// ----------------------------------------------------------------------------- businesses

interface BusinessProfileFields {
  legal_name?: string | null;
  registration_number?: string | null;
  tax_identification_number?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
}

export interface BusinessCreateRequest extends BusinessProfileFields {
  name: string;
  country_code?: string;
  base_currency?: string;
  timezone?: string;
  language?: Language;
  date_format?: DateFormat;
}

/** Partial update. Currency / time zone / language are NOT accepted here (use settings). */
export interface BusinessUpdateRequest extends BusinessProfileFields {
  name?: string;
  country_code?: string;
  version?: number;
}

export interface BusinessSettingsUpdateRequest {
  base_currency?: string;
  timezone?: string;
  language?: Language;
  date_format?: DateFormat;
  version?: number;
}

export type BusinessStatusFilter = "active" | "deactivated" | "all";
export type BusinessSort = "name" | "-name" | "created_at" | "-created_at" | "updated_at" | "-updated_at";

export interface BusinessListParams {
  page?: number;
  page_size?: number;
  q?: string;
  status?: BusinessStatusFilter;
  sort?: BusinessSort;
}

export interface BusinessSummary {
  id: Uuid;
  name: string;
  city: string | null;
  logo_url: string | null;
  base_currency: string;
  status: BusinessStatus;
  my_role: MemberRole;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface BusinessListResponse {
  items: BusinessSummary[];
  page: number;
  page_size: number;
  total: number;
}

export interface BusinessResponse {
  id: Uuid;
  name: string;
  legal_name: string | null;
  registration_number: string | null;
  tax_identification_number: string | null;
  country_code: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logo_url: string | null;
  base_currency: string;
  timezone: string;
  status: BusinessStatus;
  deactivated_at: IsoDateTime | null;
  my_role: MemberRole;
  my_permissions: Permission[];
  version: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface BusinessSettingsResponse {
  business_id: Uuid;
  base_currency: string;
  timezone: string;
  language: Language;
  date_format: DateFormat;
  version: number;
  updated_at: IsoDateTime;
}

// ----------------------------------------------------------------------------- members

export interface SellerCreateRequest {
  phone: string;
  full_name: string;
  temporary_password: string;
  preferred_language?: Language;
}

export interface MemberStatusUpdateRequest {
  status: MemberStatus;
}

export interface MemberPasswordResetRequest {
  temporary_password: string;
}

export interface MemberResponse {
  /** Membership id — used in member URLs (not the user id). */
  id: Uuid;
  user_id: Uuid;
  phone: string;
  full_name: string;
  role: MemberRole;
  status: MemberStatus;
  must_change_password: boolean;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface MemberListResponse {
  items: MemberResponse[];
  total: number;
}
