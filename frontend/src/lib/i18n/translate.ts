import type { Language } from "@/lib/api/types";

import { en, type MessageKey, type PartialMessages } from "./messages/en";
import { ru } from "./messages/ru";
import { tg } from "./messages/tg";

export type { MessageKey } from "./messages/en";
export type TranslateParams = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: TranslateParams) => string;

export const LANGUAGES: readonly Language[] = ["tg", "ru", "en"];
export const DEFAULT_LANGUAGE: Language = "tg";

/** Language names are always shown in their own language. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  tg: "Тоҷикӣ",
  ru: "Русский",
  en: "English",
};

const catalogs: Record<Language, PartialMessages> = { en, tg, ru };

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

export function isMessageKey(value: string): value is MessageKey {
  return Object.prototype.hasOwnProperty.call(en, value);
}

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function createTranslator(language: Language): Translate {
  const catalog = catalogs[language];
  return (key, params) => interpolate(catalog[key] ?? en[key], params);
}

/** Keys of English that the given language does not translate yet. */
export function missingKeys(language: Language): MessageKey[] {
  const catalog = catalogs[language];
  return (Object.keys(en) as MessageKey[]).filter((key) => catalog[key] === undefined);
}
