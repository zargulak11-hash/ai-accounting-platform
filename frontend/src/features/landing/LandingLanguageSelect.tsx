import { clsx } from "clsx";

import type { Language } from "@/lib/api/types";
import { LANGUAGE_NAMES, LANGUAGES } from "@/lib/i18n/translate";

import { useLandingText } from "./landing-i18n";

/** Short codes shown on the website switch. Tajik is shown as "TJ" (country), as visitors expect. */
const SHORT: Record<Language, string> = { tg: "TJ", ru: "RU", en: "EN" };

export function LandingLanguageSelect({ className }: { className?: string }) {
  const { lt, language, setLanguage } = useLandingText();
  return (
    <div role="group" aria-label={lt("nav.language")} className={clsx("lp-lang", className)}>
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          aria-label={LANGUAGE_NAMES[code]}
          onClick={() => setLanguage(code)}
          className="lp-lang-option"
        >
          {SHORT[code]}
        </button>
      ))}
    </div>
  );
}
