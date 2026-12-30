import { clsx } from "clsx";
import type { ComponentProps } from "react";

import { fieldControlClasses } from "./field-classes";

export type TextareaProps = ComponentProps<"textarea"> & { invalid?: boolean };

/** Multi-line text field with the same theme tokens as Input. */
export function Textarea({ invalid = false, className, rows = 3, ...rest }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      rows={rows}
      className={clsx(fieldControlClasses, "min-h-[90px] resize-y py-3 leading-relaxed", className)}
      {...rest}
    />
  );
}
