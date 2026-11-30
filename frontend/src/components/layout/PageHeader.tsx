import type { ReactNode } from "react";

import { LanguageSwitcher } from "./LanguageSwitcher";

/**
 * Reference header: "Шоми хуш, Зарина" (30 px extra-bold, 38 px line) with a 12 px teal subtitle;
 * on the right, 7 px lower, the 210 px field (search in the reference → language selector here)
 * followed by the page's primary action.
 */
export function PageHeader({
  title,
  description,
  actions,
  tools,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Controls left of the actions; defaults to the language selector. */
  tools?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-col gap-4 sm:mb-[14px] md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-[34px] font-extrabold tracking-[-0.02em] text-fg sm:text-[30px] sm:leading-[38px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 truncate text-[12px] leading-4 font-medium text-fg-teal">{description}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4 md:pt-[7px]">
        {tools ?? <LanguageSwitcher />}
        {actions}
      </div>
    </header>
  );
}
