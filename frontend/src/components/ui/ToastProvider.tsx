import { clsx } from "clsx";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useI18n } from "@/lib/i18n/context";

import { ToastContext, type ToastApi, type ToastInput, type ToastTone } from "./toast-context";

const AUTO_DISMISS_MS = 5000;
const MAX_VISIBLE = 4;

const icons: Record<ToastTone, typeof Info> = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  danger: XCircle,
};
const iconClasses: Record<ToastTone, string> = {
  success: "text-success",
  info: "text-info",
  warning: "text-warning",
  danger: "text-danger",
};

interface ToastItem extends ToastInput {
  id: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const show = useCallback(
    (toast: ToastInput) => {
      const id = nextId.current++;
      setToasts((items) => [...items, { ...toast, id }].slice(-MAX_VISIBLE));
      timers.current.set(
        id,
        setTimeout(() => {
          dismiss(id);
        }, AUTO_DISMISS_MS),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ show }), [show]);

  return (
    <ToastContext value={api}>
      {children}
      <section
        aria-label={t("common.notifications")}
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6"
      >
        {toasts.map((toast) => {
          const tone = toast.tone ?? "info";
          const Icon = icons[tone];
          return (
            <div
              key={toast.id}
              role="status"
              className="pointer-events-auto flex w-full max-w-sm gap-3 rounded-xl border border-line-strong bg-surface-overlay px-4 py-3 shadow-overlay animate-rise-in"
            >
              <Icon className={clsx("mt-0.5 size-4 shrink-0", iconClasses[tone])} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-fg">{toast.title}</p>
                {toast.description ? <p className="mt-0.5 text-sm text-fg-muted">{toast.description}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  dismiss(toast.id);
                }}
                aria-label={t("common.dismiss")}
                className="-mr-1 shrink-0 rounded-md p-1 text-fg-subtle transition-colors hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
          );
        })}
      </section>
    </ToastContext>
  );
}
