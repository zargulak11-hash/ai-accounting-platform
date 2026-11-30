import { clsx } from "clsx";

/** Reference: search field "Ҷустуҷӯ" — filled #203e32, no visible border, radius 12, 45 px high. */
export const fieldControlClasses = clsx(
  "block w-full rounded-xl border border-transparent bg-field px-4 text-sm text-fg placeholder:text-fg-subtle",
  "transition-[background-color,border-color,box-shadow] duration-150 ease-out-soft",
  "hover:bg-field-hover",
  "focus:border-brand-400/60 focus:outline-none focus:ring-3 focus:ring-brand-400/15",
  "aria-invalid:border-danger/60 aria-invalid:focus:ring-danger/15",
  "disabled:cursor-not-allowed disabled:opacity-60",
  "read-only:hover:bg-field read-only:focus:ring-0",
);
