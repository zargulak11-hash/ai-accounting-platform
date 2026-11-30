import { clsx } from "clsx";
import type { ComponentProps, ReactNode } from "react";

/**
 * Reference card: diagonal emerald gradient, hairline white/5 border, 18 px radius.
 * Content padding is 24 px (reference 15 px × 5/3).
 */
export function Card({ className, ...rest }: ComponentProps<"section">) {
  return (
    <section className={clsx("min-w-0 rounded-card border border-line bg-surface bg-card shadow-card", className)} {...rest} />
  );
}

/** Reference card title row: "Даромад ва харҷ" (17 px bold) + legend/link on the right. */
export function CardHeader({
  title,
  description,
  actions,
  className,
  titleId,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** Give the card `aria-labelledby={titleId}` so it becomes a named region for screen readers. */
  titleId?: string;
}) {
  return (
    <header className={clsx("flex flex-wrap items-center justify-between gap-3 px-6 pt-6", className)}>
      <div className="min-w-0 space-y-1">
        <h2 id={titleId} className="text-[17px] leading-6 font-bold tracking-[-0.01em] text-fg">
          {title}
        </h2>
        {description ? <p className="text-[13px] text-fg-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-3">{actions}</div> : null}
    </header>
  );
}

export function CardBody({ className, ...rest }: ComponentProps<"div">) {
  return <div className={clsx("px-6 py-5", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: ComponentProps<"footer">) {
  return (
    <footer
      className={clsx("flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4", className)}
      {...rest}
    />
  );
}

/** Reference inset bar ("Аз AI пурсед…"): darker panel inside a card, 14 px radius. */
export function InsetPanel({ className, ...rest }: ComponentProps<"div">) {
  return <div className={clsx("rounded-2xl bg-surface-inset", className)} {...rest} />;
}
