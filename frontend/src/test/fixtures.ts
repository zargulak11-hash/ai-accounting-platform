/**
 * Response fixtures shaped exactly like the backend contract
 * (docs/api/mini-module-01-business-account-access.md, backend/app/schemas/*).
 */
import { HttpResponse } from "msw";

import type {
  ApiErrorEnvelope,
  BusinessResponse,
  BusinessSettingsResponse,
  MemberResponse,
  MeResponse,
  Permission,
  TokenPair,
} from "@/lib/api/types";

export const API = "*/api/v1";

export const OWNER_PERMISSIONS: Permission[] = [
  "business:deactivate",
  "business:read",
  "business:restore",
  "business:update",
  "business_settings:update",
  "member:manage",
  "member:read",
];

export const BUSINESS_ID = "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

export function tokenPair(n: number): TokenPair {
  return {
    token_type: "bearer",
    access_token: `access-${n}`,
    access_token_expires_in: 900,
    refresh_token: `refresh-${n}`,
    refresh_token_expires_at: "2099-01-01T00:00:00Z",
  };
}

export function me(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    id: "3f1d2c4b-8a9e-4c1d-9b2a-1e2f3a4b5c6d",
    phone: "+992901234567",
    full_name: "Rustam Karimov",
    email: null,
    preferred_language: "tg",
    must_change_password: false,
    created_at: "2026-11-26T10:00:00Z",
    businesses: [],
    ...overrides,
  };
}

export function business(overrides: Partial<BusinessResponse> = {}): BusinessResponse {
  return {
    id: BUSINESS_ID,
    name: "Dilshod Market",
    legal_name: null,
    registration_number: null,
    tax_identification_number: "510012345",
    country_code: "TJ",
    city: "Dushanbe",
    address: "Rudaki Avenue 10",
    phone: "+992 37 221 00 00",
    email: null,
    website: null,
    logo_url: null,
    base_currency: "TJS",
    timezone: "Asia/Dushanbe",
    status: "active",
    deactivated_at: null,
    my_role: "owner",
    my_permissions: OWNER_PERMISSIONS,
    version: 1,
    created_at: "2026-11-26T10:05:00Z",
    updated_at: "2026-11-26T10:05:00Z",
    ...overrides,
  };
}

export function settings(overrides: Partial<BusinessSettingsResponse> = {}): BusinessSettingsResponse {
  return {
    business_id: BUSINESS_ID,
    base_currency: "TJS",
    timezone: "Asia/Dushanbe",
    language: "tg",
    date_format: "DD.MM.YYYY",
    version: 1,
    updated_at: "2026-11-26T10:05:00Z",
    ...overrides,
  };
}

export function member(overrides: Partial<MemberResponse> = {}): MemberResponse {
  return {
    id: "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f",
    user_id: "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d",
    phone: "+992930001122",
    full_name: "Seller One",
    role: "seller",
    status: "active",
    must_change_password: true,
    created_at: "2026-11-26T11:00:00Z",
    updated_at: "2026-11-26T11:00:00Z",
    ...overrides,
  };
}

/** POST /auth/login and /auth/register response (AuthResponse). */
export function authResponse(user: Partial<MeResponse> = {}, tokens = tokenPair(1)) {
  const full = me(user);
  // AuthResponse.user is UserResponse: the same fields as /me without `businesses`.
  const userResponse = {
    id: full.id,
    phone: full.phone,
    full_name: full.full_name,
    email: full.email,
    preferred_language: full.preferred_language,
    must_change_password: full.must_change_password,
    created_at: full.created_at,
  };
  return { user: userResponse, tokens };
}

export function apiError(
  status: number,
  code: string,
  message = "Error message from the backend.",
  details: ApiErrorEnvelope["error"]["details"] = [],
  headers: Record<string, string> = {},
) {
  const body: ApiErrorEnvelope = { error: { code, message, details, request_id: "req-123" } };
  return HttpResponse.json(body, { status, headers: { "X-Request-ID": "req-123", ...headers } });
}
