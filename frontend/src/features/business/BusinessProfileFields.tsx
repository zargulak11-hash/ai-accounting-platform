import type { FieldErrors, FieldValues, Path, UseFormRegister } from "react-hook-form";

import { FormField } from "@/components/forms/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useI18n } from "@/lib/i18n/context";
import { countryOptions } from "@/lib/reference/reference-data";

import type { BusinessProfileForm } from "./schemas";

type ProfileKey = keyof BusinessProfileForm;

/**
 * The documented profile fields (except `name`, which each form places itself), laid out in the
 * reference card style. Generic so both the create form and the profile editor can use it.
 */
export function BusinessProfileFields<T extends FieldValues & BusinessProfileForm>({
  register,
  errors,
  currentCountry,
}: {
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
  currentCountry?: string;
}) {
  const { t, language } = useI18n();
  const field = (name: ProfileKey) => register(name as Path<T>);
  const error = (name: ProfileKey) => {
    const entry = errors[name];
    return typeof entry?.message === "string" ? entry.message : undefined;
  };

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormField label={t("business.field.legalName")} optional error={error("legal_name")}>
          {(control) => <Input {...control} autoComplete="organization" {...field("legal_name")} />}
        </FormField>
      </div>
      <FormField label={t("business.field.taxId")} optional error={error("tax_identification_number")}>
        {(control) => <Input {...control} className="tabular" {...field("tax_identification_number")} />}
      </FormField>
      <FormField label={t("business.field.registrationNumber")} optional error={error("registration_number")}>
        {(control) => <Input {...control} className="tabular" {...field("registration_number")} />}
      </FormField>
      <FormField label={t("business.field.country")} error={error("country_code")}>
        {(control) => (
          <Select {...control} options={countryOptions(language, currentCountry)} {...field("country_code")} />
        )}
      </FormField>
      <FormField label={t("business.field.city")} optional error={error("city")}>
        {(control) => <Input {...control} autoComplete="address-level2" {...field("city")} />}
      </FormField>
      <div className="sm:col-span-2">
        <FormField label={t("business.field.address")} optional error={error("address")}>
          {(control) => <Input {...control} autoComplete="street-address" {...field("address")} />}
        </FormField>
      </div>
      <FormField label={t("business.field.phone")} optional error={error("phone")}>
        {(control) => <Input {...control} type="tel" inputMode="tel" className="tabular" {...field("phone")} />}
      </FormField>
      <FormField label={t("business.field.email")} optional error={error("email")}>
        {(control) => <Input {...control} type="email" autoComplete="email" {...field("email")} />}
      </FormField>
      <FormField label={t("business.field.website")} optional error={error("website")}>
        {(control) => <Input {...control} inputMode="url" placeholder="https://" {...field("website")} />}
      </FormField>
      <FormField
        label={t("business.field.logoUrl")}
        optional
        hint={t("business.field.logoUrlHint")}
        error={error("logo_url")}
      >
        {(control) => <Input {...control} inputMode="url" placeholder="https://" {...field("logo_url")} />}
      </FormField>
    </div>
  );
}
