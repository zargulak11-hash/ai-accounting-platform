import { clsx } from "clsx";
import type { ComponentProps } from "react";

/** Horizontally scrollable on small screens so the page itself never scrolls sideways. */
export function Table({ className, ...rest }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={clsx("w-full border-collapse text-left text-sm", className)} {...rest} />
    </div>
  );
}

export function THead({ className, ...rest }: ComponentProps<"thead">) {
  return <thead className={clsx("border-b border-line", className)} {...rest} />;
}

export function TBody({ className, ...rest }: ComponentProps<"tbody">) {
  return <tbody className={clsx("divide-y divide-line", className)} {...rest} />;
}

export function TR({ className, ...rest }: ComponentProps<"tr">) {
  return <tr className={clsx("transition-colors hover:bg-surface-raised/60", className)} {...rest} />;
}

export function TH({ className, scope = "col", ...rest }: ComponentProps<"th">) {
  return (
    <th
      scope={scope}
      className={clsx(
        "px-4 py-3 text-xs font-medium tracking-wide whitespace-nowrap text-fg-subtle uppercase first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6",
        className,
      )}
      {...rest}
    />
  );
}

export function TD({ className, ...rest }: ComponentProps<"td">) {
  return (
    <td
      className={clsx("px-4 py-3.5 align-middle text-fg first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6", className)}
      {...rest}
    />
  );
}
