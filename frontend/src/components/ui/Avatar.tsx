import { clsx } from "clsx";

import { initialOf } from "./initial";

/** Reference activity avatars: 36 px circle, mint (#275241 / #5be2ad) or gold (#434327 / #f2b84a), bold letter. */
const tones = {
  brand: "bg-brand-800 text-brand-500",
  gold: "bg-gold-900 text-gold-400",
  neutral: "bg-white/[0.06] text-fg-nav",
} as const;

export type AvatarTone = keyof typeof tones;

export function Avatar({ name, tone = "brand", className }: { name: string; tone?: AvatarTone; className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
        tones[tone],
        className,
      )}
    >
      {initialOf(name)}
    </span>
  );
}
