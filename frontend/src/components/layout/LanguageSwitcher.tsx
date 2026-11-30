import { clsx } from "clsx";
import { ChevronDown } from "lucide-react";

import { fieldControlClasses } from "@/components/ui/field-classes";
import { useI18n } from "@/lib/i18n/context";
import { isLanguage, LANGUAGE_NAMES, LANGUAGES } from "@/lib/i18n/translate";

/** Styled exactly like the reference search field: 210×45, #203e32, radius 12. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <label className={clsx("relative block w-full sm:w-[210px]", className)}>
      <span className="sr-only">{t("language.label")}</span>
      <select
        value={language}
        onChange={(event) => {
          if (isLanguage(event.target.value)) setLanguage(event.target.value);
        }}
        className={clsx(fieldControlClasses, "h-[45px] cursor-pointer appearance-none pr-10 text-fg-nav")}
      >
        {LANGUAGES.map((code) => (
          <option key={code} value={code} lang={code} className="bg-surface-overlay text-fg">
            {LANGUAGE_NAMES[code]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
    </label>
  );
}
