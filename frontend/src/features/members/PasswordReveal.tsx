import { Check, Copy, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n/context";

/**
 * One-time view of the temporary password the owner just submitted (manual or generated).
 * The backend never returns it; it exists only in this dialog's memory and is discarded on "Done".
 */
export function PasswordReveal({ password, onDone }: { password: string; onDone: () => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");

  // Shown in place of the form inside an already-open dialog: move keyboard focus to the password.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const copy = async () => {
    try {
      // Not available on insecure (non-HTTPS) origins, even though the DOM typings say it always exists.
      const clipboard = (navigator as Partial<Navigator>).clipboard;
      if (!clipboard) throw new Error("Clipboard API unavailable");
      await clipboard.writeText(password);
      setCopyState("copied");
    } catch {
      inputRef.current?.select();
      setCopyState("manual");
    }
  };

  return (
    <div className="space-y-4">
      <Alert tone="warning" title={t("staff.reveal.onlyNow")}>
        {t("staff.reveal.inPerson")}
      </Alert>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          readOnly
          data-autofocus=""
          value={password}
          aria-label={t("staff.field.temporaryPassword")}
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          onFocus={(event) => {
            event.currentTarget.select();
          }}
          className="h-[52px] min-w-0 flex-1 rounded-xl border border-brand-400/30 bg-surface-inset px-4 text-[20px] font-bold tracking-[0.06em] text-fg tabular focus:border-brand-400 focus:outline-none"
        />
        <Button
          variant={copyState === "copied" ? "secondary" : "primary"}
          size="lg"
          onClick={() => {
            void copy();
          }}
          leadingIcon={copyState === "copied" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        >
          {copyState === "copied" ? t("staff.reveal.copied") : t("staff.reveal.copy")}
        </Button>
      </div>
      <p role="status" className="flex items-start gap-2 text-[12px] leading-4 font-medium text-fg-subtle">
        <ShieldAlert className="mt-px size-3.5 shrink-0" aria-hidden />
        {copyState === "manual" ? t("staff.reveal.copyFailed") : t("staff.reveal.clipboard")}
      </p>
      <div className="flex justify-end">
        <Button onClick={onDone}>{t("staff.reveal.done")}</Button>
      </div>
    </div>
  );
}
