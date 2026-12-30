/**
 * Money is a decimal STRING end to end (Module 02 contract §0): the API sends "7.00", "0.125", and only accepts
 * strings such as "7", "7.5", "7.50". Nothing here converts money to a JS number — every function works on the
 * characters of the string, so no precision is ever lost.
 */

/** Same shape the backend accepts after trimming: digits, optional "." and 1+ digits. */
const AMOUNT = /^(\d+)(?:\.(\d+))?$/;

/** Most integer digits the backend accepts (`The amount is too large.`). */
export const MAX_INTEGER_DIGITS = 15;

/**
 * What the user typed → the string to send. Trims, and accepts a comma as the decimal separator (Tajik/Russian
 * keyboards) by turning it into a dot: the request always carries a dot. Does not validate.
 */
export function normalizeAmountInput(raw: string): string {
  return raw.trim().replace(",", ".");
}

export type AmountProblem = "format" | "tooLarge" | "decimals";

/** Checks a normalized amount against the backend rule: ≥ 0, ≤ 15 integer digits, ≤ `decimals` fraction digits. */
export function amountProblem(value: string, decimals: number): AmountProblem | null {
  const match = AMOUNT.exec(value);
  if (!match) return "format";
  const [, whole = "", fraction = ""] = match;
  if (whole.replace(/^0+(?=\d)/, "").length > MAX_INTEGER_DIGITS) return "tooLarge";
  if (fraction.length > decimals) return "decimals";
  return null;
}

/** Canonical form for comparisons without floats: "007.50" → "7.5", "7.00" → "7", "0.000" → "0". */
export function canonicalAmount(value: string): string {
  const match = AMOUNT.exec(value.trim());
  if (!match) return value.trim();
  const whole = (match[1] ?? "0").replace(/^0+(?=\d)/, "");
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  return fraction === "" ? whole : `${whole}.${fraction}`;
}

/** True when two decimal strings are the same amount ("7" equals "7.00"). */
export function sameAmount(a: string, b: string): boolean {
  return canonicalAmount(a) === canonicalAmount(b);
}

/** Thousands separator and the space before the currency (never break "7.00" from "TJS"). */
const NARROW_NBSP = String.fromCharCode(0x202f);
const NBSP = String.fromCharCode(0x00a0);

/** Groups the integer part with a narrow no-break space: "1250000" → "1 250 000". */
function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NBSP);
}

/**
 * Display form of an API amount with its currency: "1250.50" + "TJS" → "1 250.50 TJS". The fraction digits are
 * kept exactly as the API sent them (2–4); a string that is not a plain amount is shown unchanged.
 */
export function formatMoney(amount: string, currency: string): string {
  const match = AMOUNT.exec(amount);
  if (!match) return `${amount} ${currency}`;
  const whole = groupThousands(match[1] ?? "0");
  const fraction = match[2];
  return `${fraction === undefined ? whole : `${whole}.${fraction}`}${NBSP}${currency}`;
}
