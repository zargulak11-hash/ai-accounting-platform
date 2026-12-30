/**
 * DEVELOPMENT ONLY — renders real screens with SAMPLE data for visual review/screenshots without a
 * running backend: /__design/account, /__design/set-password, /__design/business[/profile|/settings|/staff],
 * Module 02: /__design/business/products[/new|/<id>|/<id>/edit] and /__design/business/categories
 * (add `?catalog=empty` for the empty catalog states)
 * (add `?state=deactivated` or `?role=seller` to the business routes).
 * Sample data is put into the query cache only; no tokens are created and nothing is sent unless a form
 * is submitted. Never part of a production build (see devRoutes in app/router.tsx).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";

import { AppShell, type NavItem } from "@/components/layout/AppShell";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { AccountPage } from "@/features/account/pages/AccountPage";
import { Dialog } from "@/components/ui/Dialog";
import { BusinessContext, createBusinessAccess, useBusinessAccess } from "@/features/business/business-context";
import { AddSellerDialog } from "@/features/members/AddSellerDialog";
import { StaffPage } from "@/features/members/pages/StaffPage";
import { PasswordReveal } from "@/features/members/PasswordReveal";
import { DeactivatedBanner } from "@/features/business/DeactivatedBanner";
import { BusinessPickerPage } from "@/features/business/pages/BusinessPickerPage";
import { CreateBusinessPage } from "@/features/business/pages/CreateBusinessPage";
import type {
  BusinessResponse,
  CategoryListResponse,
  CategoryResponse,
  MeResponse,
  MemberListResponse,
  Permission,
  ProductListResponse,
  ProductResponse,
  UnitListResponse,
} from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";

const SAMPLE_USER: MeResponse = {
  id: "00000000-0000-4000-8000-000000000001",
  phone: "+992901234567",
  full_name: "Зарина Каримова",
  email: "zarina@example.tj",
  preferred_language: "tg",
  must_change_password: false,
  created_at: "2026-11-26T10:00:00Z",
  businesses: [],
};

const SAMPLE_BUSINESS_ID = "00000000-0000-4000-8000-0000000000b1";
const OWNER_PERMISSIONS: Permission[] = [
  "business:deactivate",
  "business:read",
  "business:restore",
  "business:update",
  "business_settings:update",
  "member:manage",
  "member:read",
  // Module 02: owners have every permission (backend/app/core/permissions.py).
  "product:manage",
  "product:read",
  "product_cost:read",
];

function sampleBusiness(deactivated: boolean, seller: boolean): BusinessResponse {
  return {
    id: SAMPLE_BUSINESS_ID,
    name: "Dilshod Market",
    legal_name: "Dilshod Market LLC",
    registration_number: "0110012345",
    tax_identification_number: "510012345",
    country_code: "TJ",
    city: "Dushanbe",
    address: "Rudaki Avenue 10",
    phone: "+992 37 221 00 00",
    email: "shop@example.tj",
    website: "https://example.tj/",
    logo_url: null,
    base_currency: "TJS",
    timezone: "Asia/Dushanbe",
    status: deactivated ? "deactivated" : "active",
    deactivated_at: deactivated ? "2026-11-28T09:00:00Z" : null,
    my_role: seller ? "seller" : "owner",
    my_permissions: seller ? ["business:read", "product:read"] : OWNER_PERMISSIONS,
    version: 3,
    created_at: "2026-11-26T10:05:00Z",
    updated_at: "2026-11-28T09:00:00Z",
  };
}

const SAMPLE_MEMBERS: MemberListResponse = {
  items: [
    {
      id: "00000000-0000-4000-8000-0000000000m0",
      user_id: SAMPLE_USER.id,
      phone: SAMPLE_USER.phone,
      full_name: SAMPLE_USER.full_name,
      role: "owner",
      status: "active",
      must_change_password: false,
      created_at: "2026-11-26T10:05:00Z",
      updated_at: "2026-11-26T10:05:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000000m1",
      user_id: "00000000-0000-4000-8000-000000000002",
      phone: "+992930001122",
      full_name: "Фарҳод Назаров",
      role: "seller",
      status: "active",
      must_change_password: false,
      created_at: "2026-11-27T09:00:00Z",
      updated_at: "2026-11-27T09:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000000m2",
      user_id: "00000000-0000-4000-8000-000000000003",
      phone: "+992930002233",
      full_name: "Мадина Раҳимова",
      role: "seller",
      status: "active",
      must_change_password: true,
      created_at: "2026-11-28T09:00:00Z",
      updated_at: "2026-11-28T09:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000000m3",
      user_id: "00000000-0000-4000-8000-000000000004",
      phone: "+992930003344",
      full_name: "Ҷамшед Қодиров",
      role: "seller",
      status: "deactivated",
      must_change_password: false,
      created_at: "2026-11-28T10:00:00Z",
      updated_at: "2026-11-28T12:00:00Z",
    },
  ],
  total: 4,
};

/** Sample only — a fixed, obviously fake value for the screenshot of the one-time reveal view. */
const SAMPLE_REVEAL_PASSWORD = "Abcd-Efgh-2345";

/** Staff page with the Add-seller dialog open (child of BusinessScreenPreview). */
export function StaffAddPreview() {
  const { business } = useBusinessAccess();
  return (
    <>
      <StaffPage />
      <AddSellerDialog businessId={business.id} open onClose={() => undefined} />
    </>
  );
}

/** Staff page with the one-time password view (child of BusinessScreenPreview). */
export function StaffRevealPreview() {
  return (
    <>
      <StaffPage />
      <Dialog open onClose={() => undefined} title="Temporary password for Мадина Раҳимова">
        <PasswordReveal password={SAMPLE_REVEAL_PASSWORD} onDone={() => undefined} />
      </Dialog>
    </>
  );
}

function DevBadge({ label }: { label: string }) {
  return (
    <p className="fixed bottom-3 left-3 z-50 rounded-md bg-gold-900 px-2 py-0.5 text-[10px] font-bold text-gold-400">
      {label}
    </p>
  );
}

function SampleUser({ children, mustChangePassword = false }: { children: ReactNode; mustChangePassword?: boolean }) {
  const queryClient = useQueryClient();
  useState(() => {
    queryClient.setQueryData(queryKeys.me, { ...SAMPLE_USER, must_change_password: mustChangePassword });
    return true;
  });
  return (
    <>
      {children}
      <DevBadge label="DEV · sample user" />
    </>
  );
}

export function AccountScreenPreview() {
  return (
    <SampleUser>
      <AppShell>
        <AccountPage />
      </AppShell>
    </SampleUser>
  );
}

/** Layout route; the real SetPasswordPage is its child. */
export function SetPasswordScreenPreview() {
  return (
    <SampleUser mustChangePassword>
      <AuthLayout />
    </SampleUser>
  );
}

/** Business picker with a sample first page (same query key as the real default list request). */
export function BusinessListScreenPreview() {
  const queryClient = useQueryClient();
  useState(() => {
    queryClient.setQueryData(queryKeys.me, SAMPLE_USER);
    queryClient.setQueryData(queryKeys.businesses.list({ page: 1, page_size: 12, status: "active", sort: "-created_at" }), {
      items: [
        { ...sampleBusiness(false, false), my_role: "owner" },
        { ...sampleBusiness(false, true), id: "00000000-0000-4000-8000-0000000000b2", name: "Khujand Shop", city: "Khujand" },
        {
          ...sampleBusiness(false, false),
          id: "00000000-0000-4000-8000-0000000000b3",
          name: "Kulob Pharmacy",
          city: "Kulob",
          base_currency: "USD",
        },
      ],
      page: 1,
      page_size: 12,
      total: 3,
    });
    return true;
  });
  return (
    <>
      <AppShell>
        <BusinessPickerPage />
      </AppShell>
      <DevBadge label="DEV · sample businesses" />
    </>
  );
}

export function CreateBusinessScreenPreview() {
  return (
    <SampleUser>
      <AppShell>
        <CreateBusinessPage />
      </AppShell>
    </SampleUser>
  );
}

// ------------------------------------------------------------------ Module 02 sample catalog (cache only)

const SAMPLE_UNITS: UnitListResponse = {
  items: (
    [
      ["pcs", false, "дона", "шт", "pcs"],
      ["pack", false, "баста", "упак", "pack"],
      ["box", false, "қуттӣ", "кор", "box"],
      ["kg", true, "кг", "кг", "kg"],
      ["g", true, "г", "г", "g"],
      ["l", true, "л", "л", "l"],
      ["ml", true, "мл", "мл", "ml"],
      ["m", true, "м", "м", "m"],
    ] as const
  ).map(([code, fractional, tg, ru, en]) => ({
    code,
    fractional,
    quantity_decimals: fractional ? 3 : 0,
    labels: { tg, ru, en },
  })),
};

function sampleCategory(n: number, name: string, count: number, active = true): CategoryResponse {
  return {
    id: `00000000-0000-4000-8000-0000000000c${n}`,
    name,
    status: active ? "active" : "deactivated",
    product_count: count,
    deactivated_at: active ? null : "2026-12-10T08:00:00Z",
    version: 1,
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-01T08:00:00Z",
  };
}

const SAMPLE_CATEGORIES = [
  sampleCategory(1, "Нӯшокиҳо", 2),
  sampleCategory(2, "Маҳсулоти ширӣ", 1),
  sampleCategory(3, "Нон ва қаннодӣ", 0),
  sampleCategory(4, "Мавсимӣ", 0, false),
];

function sampleProduct(
  n: number,
  name: string,
  sku: string | null,
  unit: ProductResponse["unit"],
  category: CategoryResponse | null,
  prices: [string | null, string],
  barcode: string | null,
  active = true,
): ProductResponse {
  return {
    id: `00000000-0000-4000-8000-0000000000e${n}`,
    name,
    description: null,
    sku,
    unit,
    category: category ? { id: category.id, name: category.name } : null,
    purchase_price: prices[0],
    selling_price: prices[1],
    currency: "TJS",
    barcodes: barcode ? [{ id: `00000000-0000-4000-8000-0000000000d${n}`, barcode, created_at: "2026-12-01T09:00:00Z" }] : [],
    status: active ? "active" : "deactivated",
    deactivated_at: active ? null : "2026-12-12T09:00:00Z",
    version: 1,
    created_at: "2026-12-01T09:00:00Z",
    updated_at: "2026-12-01T09:00:00Z",
  };
}

const [DRINKS, DAIRY] = SAMPLE_CATEGORIES as [CategoryResponse, CategoryResponse];
const SAMPLE_PRODUCTS = [
  sampleProduct(1, "Оби газдор 0,5 л", "WATER-05", "pcs", DRINKS, ["5.20", "7.00"], "4870000000011"),
  sampleProduct(2, "Шарбати себ 1 л", "JUICE-1", "pcs", DRINKS, ["11.50", "15.00"], "4870000000028"),
  sampleProduct(3, "Шир 3,2%", "MILK-32", "l", DAIRY, ["8.40", "10.50"], null),
  sampleProduct(4, "Шакар", null, "kg", null, ["9.00", "11.00"], "4870000000035"),
];

/** Sample catalog answers for every catalog query of the sample business (any filter); nothing is fetched. */
function seedCatalog(queryClient: ReturnType<typeof useQueryClient>, empty: boolean, seller: boolean) {
  const products = (empty ? [] : SAMPLE_PRODUCTS).map((p) => (seller ? { ...p, purchase_price: null } : p));
  const categories = empty ? [] : SAMPLE_CATEGORIES;
  const fixed = { staleTime: Number.POSITIVE_INFINITY, retry: false } as const;
  const page: ProductListResponse = { items: products, page: 1, page_size: 25, total: products.length };
  queryClient.setQueryDefaults(queryKeys.businesses.productLists(SAMPLE_BUSINESS_ID), { ...fixed, initialData: page });
  const categoryList: CategoryListResponse = { items: categories, total: categories.length };
  queryClient.setQueryDefaults(queryKeys.businesses.categories(SAMPLE_BUSINESS_ID), { ...fixed, initialData: categoryList });
  queryClient.setQueryData(queryKeys.productUnits, SAMPLE_UNITS);
  for (const p of products) queryClient.setQueryData(queryKeys.businesses.product(SAMPLE_BUSINESS_ID, p.id), p);
}

/** Layout route for the real business pages (overview, profile, settings, catalog) with a sample business. */
export function BusinessScreenPreview() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const deactivated = params.get("state") === "deactivated";
  const seller = params.get("role") === "seller";
  const emptyCatalog = params.get("catalog") === "empty";
  const business = useMemo(() => sampleBusiness(deactivated, seller), [deactivated, seller]);
  useState(() => {
    seedCatalog(queryClient, emptyCatalog, seller);
    queryClient.setQueryData(queryKeys.me, SAMPLE_USER);
    queryClient.setQueryData(queryKeys.businesses.detail(SAMPLE_BUSINESS_ID), business);
    queryClient.setQueryData(queryKeys.businesses.settings(SAMPLE_BUSINESS_ID), {
      business_id: SAMPLE_BUSINESS_ID,
      base_currency: "TJS",
      timezone: "Asia/Dushanbe",
      language: "tg",
      date_format: "DD.MM.YYYY",
      version: 2,
      updated_at: "2026-11-27T08:00:00Z",
    });
    queryClient.setQueryData(queryKeys.businesses.members(SAMPLE_BUSINESS_ID), SAMPLE_MEMBERS);
    return true;
  });
  const access = useMemo(() => createBusinessAccess(business), [business]);
  const suffix = params.toString() ? `?${params.toString()}` : "";
  const nav: NavItem[] = [
    { to: `/__design/business${suffix}`, label: "nav.overview", end: true },
    { to: `/__design/business/products${suffix}`, label: "nav.products" },
    { to: `/__design/business/categories${suffix}`, label: "nav.categories" },
    { to: `/__design/business/profile${suffix}`, label: "nav.profile" },
    ...(access.can("member:read") ? [{ to: `/__design/business/staff${suffix}`, label: "nav.staff" } as NavItem] : []),
    { to: `/__design/business/settings${suffix}`, label: "nav.settings" },
  ];

  return (
    <BusinessContext value={access}>
      <AppShell nav={nav} notice={<DeactivatedBanner />} />
      <DevBadge label="DEV · sample business" />
    </BusinessContext>
  );
}
