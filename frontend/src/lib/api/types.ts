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
  | "member:manage"
  // Module 02 — products & barcodes (owner: all three; seller: product:read only)
  | "product:read"
  | "product:manage"
  | "product_cost:read";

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

// ----------------------------------------------------------------------------- Module 02: products & barcodes
// Verified against backend/app/schemas/product.py (origin/zarina b96a5a6) and
// docs/api/mini-module-02-products-barcodes.md. No stock, image, VAT or barcode-type fields exist.

/** Money as a decimal string, e.g. "12.50". Never a JS number. */
export type DecimalString = string;

export type UnitCode = "pcs" | "pack" | "box" | "kg" | "g" | "l" | "ml" | "m";
export type ProductStatus = "active" | "deactivated";
export type CategoryStatus = "active" | "deactivated";
export type CatalogStatusFilter = "active" | "deactivated" | "all";
export type ProductSort =
  | "name"
  | "-name"
  | "created_at"
  | "-created_at"
  | "updated_at"
  | "-updated_at"
  | "selling_price"
  | "-selling_price";

export interface UnitLabels {
  tg: string;
  ru: string;
  en: string;
}

export interface UnitResponse {
  code: UnitCode;
  fractional: boolean;
  /** 0 or 3 — for quantities in later modules (Module 02 has no quantity fields). */
  quantity_decimals: number;
  labels: UnitLabels;
}

export interface UnitListResponse {
  items: UnitResponse[];
}

export interface CategoryResponse {
  id: Uuid;
  name: string;
  status: CategoryStatus;
  /** Number of ACTIVE products in this category. */
  product_count: number;
  deactivated_at: IsoDateTime | null;
  version: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface CategoryListResponse {
  items: CategoryResponse[];
  total: number;
}

export interface CategoryCreateRequest {
  name: string;
}

export interface CategoryUpdateRequest {
  name: string;
  version?: number;
}

/** Category as embedded in a product: no status (join with the category list to know it). */
export interface CategoryRef {
  id: Uuid;
  name: string;
}

export interface ProductBarcodeResponse {
  /** Use this id for DELETE …/barcodes/{barcode_id}. */
  id: Uuid;
  barcode: string;
  created_at: IsoDateTime;
}

export interface ProductResponse {
  id: Uuid;
  name: string;
  description: string | null;
  sku: string | null;
  unit: UnitCode;
  category: CategoryRef | null;
  /** Always null for callers without product_cost:read (sellers). */
  purchase_price: DecimalString | null;
  selling_price: DecimalString;
  /** Business base currency, e.g. "TJS". */
  currency: string;
  barcodes: ProductBarcodeResponse[];
  status: ProductStatus;
  deactivated_at: IsoDateTime | null;
  version: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface ProductListResponse {
  items: ProductResponse[];
  page: number;
  page_size: number;
  total: number;
}

export interface ProductListParams {
  page?: number;
  /** 1–100, default 25. */
  page_size?: number;
  /** ≤ 100 characters: name contains · SKU starts with · barcode equals. */
  q?: string;
  status?: CatalogStatusFilter;
  /** A category id, or "none" for products without a category. */
  category_id?: string;
  has_barcode?: boolean;
  sort?: ProductSort;
}

export interface ProductCreateRequest {
  name: string;
  description?: string | null;
  sku?: string | null;
  /** Default "pcs". */
  unit?: UnitCode;
  category_id?: Uuid | null;
  purchase_price?: DecimalString | null;
  selling_price: DecimalString;
  /** 0–10 codes; omit or [] for none (null is rejected). */
  barcodes?: string[];
}

/** Partial update: only changed fields. `barcodes` and `status` are not accepted. */
export interface ProductUpdateRequest {
  name?: string;
  description?: string | null;
  sku?: string | null;
  unit?: UnitCode;
  category_id?: Uuid | null;
  purchase_price?: DecimalString | null;
  /** Cannot be cleared. */
  selling_price?: DecimalString;
  version?: number;
}

export interface BarcodeCreateRequest {
  barcode: string;
}
