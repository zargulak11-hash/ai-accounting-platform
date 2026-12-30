import { ChevronLeft, ChevronRight } from "lucide-react";

import { useI18n } from "@/lib/i18n/context";

import { Button } from "./Button";

/** Summary + previous/next, for lists paged by the backend (`total`, `page_size`). */
export function Pagination({
  page,
  pages,
  summary,
  label,
  onPage,
}: {
  page: number;
  pages: number;
  /** Already translated text, e.g. "42 in total · Page 1 of 2". */
  summary: string;
  /** Accessible name of the navigation landmark. */
  label: string;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  return (
    <nav className="mt-5 flex flex-wrap items-center justify-between gap-3" aria-label={label}>
      <p className="text-[12px] font-medium text-fg-subtle">{summary}</p>
      {pages > 1 ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            leadingIcon={<ChevronLeft className="size-3.5" aria-hidden />}
            onClick={() => {
              onPage(page - 1);
            }}
          >
            {t("common.previous")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= pages}
            onClick={() => {
              onPage(page + 1);
            }}
          >
            {t("common.next")}
            <ChevronRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
