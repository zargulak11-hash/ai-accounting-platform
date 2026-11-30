/** All application paths in one place. Business routes carry the business id, as the backend does. */
export const paths = {
  home: "/",
  login: "/login",
  register: "/register",
  setPassword: "/set-password",
  businesses: "/businesses",
  newBusiness: "/businesses/new",
  account: "/account",
  business: (businessId: string) => `/b/${encodeURIComponent(businessId)}`,
  businessProfile: (businessId: string) => `/b/${encodeURIComponent(businessId)}/profile`,
  businessSettings: (businessId: string) => `/b/${encodeURIComponent(businessId)}/settings`,
  businessStaff: (businessId: string) => `/b/${encodeURIComponent(businessId)}/staff`,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | undefined): value is string {
  return value !== undefined && UUID.test(value);
}
