import type { FieldErrors, FieldValues, Path, UseFormRegister } from "react-hook-form";

import { FormField } from "@/components/forms/FormField";
import { Select } from "@/components/ui/Select";
import { useI18n } from "@/lib/i18n/context";
import { LANGUAGE_NAMES, LANGUAGES } from "@/lib/i18n/translate";
import { currencyOptions, DATE_FORMATS, timezoneOptions } from "@/lib/reference/reference-data";

import type { SettingsForm } from "./schemas";

/** Currency, time zone, business language and date format (BusinessSettings fields). */
export function SettingsFields<T extends FieldValues & SettingsForm>({
  register,
  errors,
  current,
  disabled = false,
}: {
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
  /** Stored values, kept selectable even if this browser does not list them. */
  current?: Partial<SettingsForm>;
  disabled?: boolean;
}) {
  const { t, language } = useI18n();
  const field = (name: keyof SettingsForm) => register(name as Path<T>);
  const error = (name: keyof SettingsForm) => {
    const entry = errors[name];
    return typeof entry?.message === "string" ? entry.message : undefined;
  };

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <FormField label={t("business.field.currency")} error={error("base_currency")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            options={currencyOptions(language, current?.base_currency)}
            {...field("base_currency")}
          />
        )}
      </FormField>
      <FormField label={t("business.field.timezone")} error={error("timezone")}>
        {(control) => (
          <Select {...control} disabled={disabled} options={timezoneOptions(current?.timezone)} {...field("timezone")} />
        )}
      </FormField>
      <FormField label={t("business.field.language")} error={error("language")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            options={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
            {...field("language")}
          />
        )}
      </FormField>
      <FormField label={t("business.field.dateFormat")} error={error("date_format")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            options={DATE_FORMATS.map((format) => ({ value: format, label: format }))}
            {...field("date_format")}
          />
        )}
      </FormField>
    </div>
  );
}
