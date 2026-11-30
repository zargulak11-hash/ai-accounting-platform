import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { useI18n } from "@/lib/i18n/context";

import { Input, type InputProps } from "./Input";

export function PasswordInput({ className, ...rest }: Omit<InputProps, "type">) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const label = visible ? t("common.hidePassword") : t("common.showPassword");

  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        className={className ? `pr-12 ${className}` : "pr-12"}
        {...rest}
      />
      <button
        type="button"
        onClick={() => {
          setVisible((v) => !v);
        }}
        aria-label={label}
        title={label}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-fg-subtle transition-colors hover:text-fg"
      >
        {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  );
}
