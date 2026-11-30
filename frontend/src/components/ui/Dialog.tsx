import { clsx } from "clsx";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { useI18n } from "@/lib/i18n/context";

/**
 * Modal dialog built on the native <dialog> element: focus is trapped and restored by the browser,
 * Escape closes it, and the rest of the page becomes inert.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** When false (e.g. while saving), Escape, backdrop click and the close button do nothing. */
  dismissible?: boolean;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first focusable element (the close button); prefer the marked field.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
      className={clsx(
        "m-auto w-[calc(100%-2rem)] rounded-card border border-line bg-surface-overlay p-0 text-fg shadow-overlay",
        "open:animate-rise-in",
        { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" }[size],
      )}
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-start justify-between gap-4 px-6 pt-6">
            <div className="space-y-1.5">
              <h2 id={titleId} className="text-[17px] font-bold tracking-[-0.01em]">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="text-sm text-fg-muted">
                  {description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={!dismissible}
              aria-label={t("common.close")}
              className="-mt-1 -mr-2 rounded-md p-2 text-fg-subtle transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-40"
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>
          {children ? <div className="overflow-y-auto px-6 py-5">{children}</div> : <div className="h-5" />}
          {footer ? (
            <footer className="flex flex-col-reverse gap-2 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">
              {footer}
            </footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
