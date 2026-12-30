import { useMemo } from "react";

import type { Language } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";

import { landingEn, type LandingKey, type LandingMessages } from "./messages/en";
import { landingRu } from "./messages/ru";
import { landingTg } from "./messages/tg";

const catalogs: Record<Language, LandingMessages> = { en: landingEn, ru: landingRu, tg: landingTg };

export type LandingTranslate = (key: LandingKey, params?: Record<string, string | number>) => string;

/**
 * Landing-page text in the app's current language. The language itself (and its persistence) comes from the
 * shared I18nProvider, so choosing a language here also applies to sign-in and the app.
 */
export function useLandingText(): { lt: LandingTranslate; language: Language; setLanguage: (l: Language) => void } {
  const { language, setLanguage } = useI18n();
  const lt = useMemo<LandingTranslate>(() => {
    const catalog = catalogs[language];
    return (key, params) =>
      catalog[key].replace(/\{(\w+)\}/g, (match, name: string) =>
        params?.[name] === undefined ? match : String(params[name]),
      );
  }, [language]);
  return { lt, language, setLanguage };
}
