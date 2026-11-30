import { clsx } from "clsx";
import type { ComponentProps } from "react";

import { fieldControlClasses } from "./field-classes";

export type InputProps = ComponentProps<"input"> & { invalid?: boolean };

export function Input({ invalid = false, className, ...rest }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={clsx(fieldControlClasses, "h-[45px]", className)}
      {...rest}
    />
  );
}
