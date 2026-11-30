import type { ReactNode } from "react";

import { Card } from "@/components/ui/Card";

/** Form card for sign-in / sign-up / set-password, in the reference card style. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card className="px-6 pt-7 pb-6 sm:px-8 sm:pt-8 sm:pb-7">
      <h1 className="text-[26px] leading-[34px] font-extrabold tracking-[-0.02em] text-fg">{title}</h1>
      {description ? <p className="mt-1.5 text-[13px] font-medium text-fg-muted">{description}</p> : null}
      <div className="mt-6">{children}</div>
      {footer ? <div className="mt-6 border-t border-line pt-5 text-[13px] text-fg-muted">{footer}</div> : null}
    </Card>
  );
}
