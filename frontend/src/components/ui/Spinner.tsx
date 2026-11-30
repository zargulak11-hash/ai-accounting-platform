import { clsx } from "clsx";

const sizes = { sm: "size-4", md: "size-5", lg: "size-8" } as const;

export function Spinner({
  size = "md",
  label,
  className,
}: {
  size?: keyof typeof sizes;
  /** Accessible label; omit when the spinner is decorative (e.g. inside a busy button). */
  label?: string;
  className?: string;
}) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
      className={clsx("inline-flex items-center", className)}
    >
      <svg className={clsx("animate-spin text-brand-400", sizes[size])} viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <path d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

/** Centered spinner for a whole page or section while data loads. */
export function PageSpinner({ label }: { label: string }) {
  return (
    <div className="flex min-h-[40vh] w-full items-center justify-center">
      <Spinner size="lg" label={label} />
    </div>
  );
}
