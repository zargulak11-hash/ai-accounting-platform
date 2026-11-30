import { clsx } from "clsx";
import { LogOut } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n/context";

import { useSignOut } from "./api";

/**
 * Sign out (approved placements: sidebar bottom, My account, Set new password).
 * `appearance="nav"` matches the reference sidebar items; `"button"` is a regular secondary button.
 */
export function SignOutButton({
  appearance = "button",
  className,
}: {
  appearance?: "nav" | "button" | "ghost";
  className?: string;
}) {
  const { t } = useI18n();
  const signOut = useSignOut();
  const [pending, setPending] = useState(false);

  const handleClick = () => {
    setPending(true);
    void signOut();
  };

  if (appearance === "nav") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className={clsx(
          "flex h-[43px] w-full items-center gap-2.5 rounded-lg border border-transparent px-[15px] text-left text-[15px] font-medium text-fg-nav transition-colors hover:bg-white/[0.03] hover:text-fg disabled:opacity-60",
          className,
        )}
      >
        <LogOut className="size-4" aria-hidden />
        {t("nav.signOut")}
      </button>
    );
  }

  return (
    <Button
      variant={appearance === "ghost" ? "ghost" : "secondary"}
      onClick={handleClick}
      loading={pending}
      leadingIcon={<LogOut className="size-4" aria-hidden />}
      className={className}
    >
      {t("nav.signOut")}
    </Button>
  );
}
