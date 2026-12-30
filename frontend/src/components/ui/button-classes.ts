import { clsx } from "clsx";

/** Reference: primary "+ Сабти нав" = mint fill, dark bold text, 45×123 px, radius 12. */
const variants = {
  primary:
    "bg-brand-400 text-fg-inverse font-bold hover:bg-brand-300 hover:shadow-glow-sm active:bg-brand-press disabled:bg-brand-800 disabled:text-fg-subtle disabled:shadow-none",
  secondary:
    "bg-field text-fg font-semibold hover:bg-field-hover active:bg-surface-hover disabled:text-fg-subtle",
  ghost: "text-fg-nav font-semibold hover:bg-tint/[0.04] hover:text-fg active:bg-tint/[0.06] disabled:text-fg-subtle",
  /** Reference: gold square button in the inset bar. */
  gold: "bg-gold-fill text-fg-on-gold font-bold hover:bg-gold-fill-hover active:bg-gold-fill-press disabled:opacity-50",
  /** Reference: cream button on the dark document card. */
  cream: "bg-cream text-fg-inverse font-semibold hover:bg-cream-hover active:bg-cream disabled:opacity-50",
  /** Reference: mint text-only action ("Тасдиқ", "Ҳама"). */
  link: "text-link font-semibold hover:text-link-hover disabled:text-fg-subtle",
  /** Text-only action on the document card (its own colours in each theme). */
  documentLink: "text-document-link font-semibold hover:text-document-link-hover disabled:opacity-50",
  danger:
    "bg-danger-strong text-fg-inverse font-bold hover:bg-danger-hover active:bg-danger-strong disabled:opacity-50",
} as const;

const sizes = {
  sm: "h-[34px] gap-1.5 rounded-lg px-3 text-[13px]",
  md: "h-[45px] gap-1.5 rounded-xl px-4 text-sm",
  lg: "h-12 gap-2 rounded-xl px-6 text-[15px]",
  icon: "size-[38px] rounded-[10px]",
  inline: "gap-1 px-0 text-[13px]",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

/** Button styling, also used for links that look like buttons. */
export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string | undefined } = {}) {
  return clsx(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap",
    "transition-[background-color,color,box-shadow,opacity] duration-150 ease-out-soft",
    "disabled:cursor-not-allowed",
    variants[variant],
    sizes[size],
    fullWidth && "w-full",
    className,
  );
}
