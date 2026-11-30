import type { Language } from "@/lib/api/types";
import type { MessageKey } from "@/lib/i18n/translate";

/** Hour of day (0–23) in the given IANA time zone. */
export function hourIn(timeZone: string, date: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date);
  return Number.parseInt(hour, 10);
}

/** Greeting by local time of the business (reference: "Шоми хуш" in the evening). */
export function greetingKey(timeZone: string, date: Date = new Date()): MessageKey {
  const hour = hourIn(timeZone, date);
  if (hour >= 5 && hour < 12) return "greeting.morning";
  if (hour >= 12 && hour < 18) return "greeting.afternoon";
  return "greeting.evening";
}

/** "Панҷшанбе, 26 Ноябр" / "четверг, 26 ноября" / "Thursday, November 26" — in the business time zone. */
export function formatLongDate(language: Language, timeZone: string, date: Date = new Date()): string {
  return new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long", timeZone }).format(date);
}

/** Date in one of the backend's business date formats (BusinessSettings.date_format). */
export function formatBusinessDate(iso: string, format: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return format.replace("DD", get("day")).replace("MM", get("month")).replace("YYYY", get("year"));
}

/** Country name in the interface language, falling back to the ISO code. */
export function countryName(code: string, language: Language): string {
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
