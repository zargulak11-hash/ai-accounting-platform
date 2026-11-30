/**
 * Option lists for business forms. The backend has no reference-data endpoints; it validates with
 * pycountry (ISO 3166-1, ISO 4217) and the IANA tz database (backend/app/core/reference_data.py).
 * These lists mirror that: the backend stays the final authority (unknown values → 422 with a message).
 */
import type { DateFormat, Language } from "@/lib/api/types";

/** ISO 3166-1 alpha-2 — the 249 officially assigned codes (same set as pycountry). */
export const COUNTRY_CODES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY " +
  "BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK " +
  "FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR " +
  "IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK " +
  "ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM " +
  "PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF " +
  "TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

/** Same exclusions as the backend (_NON_OPERATING_CURRENCIES): metals, funds and testing codes. */
const NON_OPERATING_CURRENCIES = new Set([
  "XAG", "XAU", "XBA", "XBB", "XBC", "XBD", "XDR", "XPD", "XPT", "XSU", "XTS", "XUA", "XXX",
  "BOV", "CHE", "CHW", "CLF", "COU", "MXV", "USN", "UYI", "UYW",
]);

export const DATE_FORMATS: readonly DateFormat[] = ["DD.MM.YYYY", "YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"];

export const DEFAULTS = {
  country: "TJ",
  currency: "TJS",
  timezone: "Asia/Dushanbe",
  language: "tg" as Language,
  dateFormat: "DD.MM.YYYY" as DateFormat,
} as const;

export interface Option {
  value: string;
  label: string;
}

function supported(kind: "currency" | "timeZone"): string[] {
  try {
    return Intl.supportedValuesOf(kind);
  } catch {
    return [];
  }
}

/** Always keep the currently stored value selectable, even if this browser does not list it. */
function withCurrent(values: string[], current: string | undefined, extra: string[] = []): string[] {
  const set = new Set([...values, ...extra]);
  if (current) set.add(current);
  return [...set];
}

export function countryOptions(language: Language, current?: string): Option[] {
  const names = safeDisplayNames(language, "region");
  const collator = new Intl.Collator(language);
  return withCurrent(COUNTRY_CODES, current)
    .map((code) => ({ value: code, label: `${names?.of(code) ?? code} (${code})` }))
    .sort((a, b) => collator.compare(a.label, b.label));
}

export function currencyOptions(language: Language, current?: string): Option[] {
  const names = safeDisplayNames(language, "currency");
  return withCurrent(
    supported("currency").filter((code) => !NON_OPERATING_CURRENCIES.has(code)),
    current,
    [DEFAULTS.currency],
  )
    .sort()
    .map((code) => {
      const name = names?.of(code);
      return { value: code, label: name && name !== code ? `${code} — ${name}` : code };
    });
}

export function timezoneOptions(current?: string): Option[] {
  return withCurrent(supported("timeZone"), current, ["UTC", DEFAULTS.timezone])
    .sort()
    .map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }));
}

function safeDisplayNames(language: Language, type: "region" | "currency"): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([language], { type });
  } catch {
    return null;
  }
}
