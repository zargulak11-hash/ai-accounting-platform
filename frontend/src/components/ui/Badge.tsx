import { clsx } from "clsx";
import type { ReactNode } from "react";

/** Reference pill "Аз моҳи гузашта 3,1% зиёд": #254b3d fill, #57dead bold text, fully rounded, 27 px high. */
const tones = {
  brand: "bg-brand-900 text-brand-500",
  neutral: "bg-white/[0.06] text-fg-nav",
  gold: "bg-gold-900 text-gold-400",
  danger: "bg-danger/12 text-danger",
  info: "bg-info/12 text-info",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({
  tone = "brand",
  size = "md",
  dot = false,
  children,
  className,
}: {
  tone?: BadgeTone;
  size?: "sm" | "md";
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap",
        size === "md" ? "h-[27px] px-3.5 text-[12px]" : "h-[22px] px-2.5 text-[11px]",
        tones[tone],
        className,
      )}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}
