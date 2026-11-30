import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { Language } from "@/lib/api/types";

import { I18nContext, type I18nContextValue } from "./context";
import { createTranslator, DEFAULT_LANGUAGE, isLanguage } from "./translate";

/**
 * The interface-language preference is the only value kept in localStorage: it is not sensitive and
 * lets the sign-in screen open in the user's language. Tokens are never stored there.
 */
const LANGUAGE_STORAGE_KEY = "finlediq.language";

function readStoredLanguage(): Language | null {
  try {
    const value = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

function storeLanguage(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage unavailable (private mode / blocked): the choice simply lasts for this page only.
  }
}

export function I18nProvider({ children, initialLanguage }: { children: ReactNode; initialLanguage?: Language }) {
  const [language, setLanguageState] = useState<Language>(
    () => initialLanguage ?? readStoredLanguage() ?? DEFAULT_LANGUAGE,
  );

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage: (next) => {
        setLanguageState(next);
        storeLanguage(next);
      },
      t: createTranslator(language),
    }),
    [language],
  );

  return <I18nContext value={value}>{children}</I18nContext>;
}
