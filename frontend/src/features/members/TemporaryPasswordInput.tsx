import { Eye, EyeOff, Wand2 } from "lucide-react";
import type { UseFormRegisterReturn } from "react-hook-form";

import type { FieldControlProps } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/lib/i18n/context";

/**
 * Temporary-password field: typed manually or filled by "Generate" (crypto.getRandomValues).
 * Password managers are told not to save it (it belongs to the seller, not to the signed-in owner).
 */
export function TemporaryPasswordInput({
  control,
  registration,
  visible,
  onToggleVisible,
  onGenerate,
  autoFocus = false,
}: {
  autoFocus?: boolean;
  control: FieldControlProps;
  registration: UseFormRegisterReturn;
  visible: boolean;
  onToggleVisible: () => void;
  onGenerate: () => void;
}) {
  const { t } = useI18n();
  const toggleLabel = visible ? t("common.hidePassword") : t("common.showPassword");
  return (
    <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Input
          {...control}
          type={visible ? "text" : "password"}
          data-autofocus={autoFocus ? "" : undefined}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          data-1p-ignore=""
          data-lpignore="true"
          data-form-type="other"
          className="pr-12 tabular"
          {...registration}
        />
        <button
          type="button"
          onClick={onToggleVisible}
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-fg-subtle transition-colors hover:text-fg"
        >
          {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
        </button>
      </div>
      <Button variant="secondary" onClick={onGenerate} leadingIcon={<Wand2 className="size-4" aria-hidden />}>
        {t("staff.generate")}
      </Button>
    </div>
  );
}
