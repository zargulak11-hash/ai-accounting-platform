import { clsx } from "clsx";

/** Pill group of mutually exclusive filters (same look as the business list's status filter). */
export function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={clsx("flex rounded-xl bg-field p-1", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => {
            onChange(option.value);
          }}
          className={clsx(
            "h-[37px] flex-1 rounded-lg px-4 text-[13px] font-bold whitespace-nowrap transition-colors lg:flex-none",
            value === option.value
              ? "bg-nav-active text-fg shadow-[inset_0_0_0_1px_var(--color-nav-active-line)]"
              : "text-fg-nav hover:text-fg",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
