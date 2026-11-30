import { clsx } from "clsx";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";

const tones = {
  info: { classes: "border-info/20 bg-info/[0.06]", icon: Info, iconClass: "text-info" },
  success: { classes: "border-brand-500/25 bg-brand-500/[0.07]", icon: CheckCircle2, iconClass: "text-success" },
  warning: { classes: "border-gold-400/25 bg-gold-400/[0.07]", icon: AlertTriangle, iconClass: "text-gold-400" },
  danger: { classes: "border-danger/30 bg-danger/[0.07]", icon: XCircle, iconClass: "text-danger" },
} as const;

export type AlertTone = keyof typeof tones;

export function Alert({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { classes, icon: Icon, iconClass } = tones[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={clsx("flex gap-3 rounded-2xl border px-4 py-3.5 text-[13px] animate-fade-in", classes, className)}
    >
      <Icon className={clsx("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold text-fg">{title}</p> : null}
        {children ? <div className="text-fg-muted">{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}
