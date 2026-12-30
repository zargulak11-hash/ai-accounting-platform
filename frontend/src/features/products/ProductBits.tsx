import { Badge } from "@/components/ui/Badge";
import type { CategoryRef, CategoryResponse, ProductStatus } from "@/lib/api/types";
import { useI18n } from "@/lib/i18n/context";

export function ProductStatusBadge({ status, size = "sm" }: { status: ProductStatus; size?: "sm" | "md" }) {
  const { t } = useI18n();
  const active = status === "active";
  return (
    <Badge size={size} tone={active ? "brand" : "danger"} dot>
      {t(active ? "status.active" : "status.deactivated")}
    </Badge>
  );
}

/**
 * A product's category name; marked when the category is deactivated. The embedded category has no status, so
 * it is looked up in the category list (status=all).
 */
export function CategoryLabel({
  category,
  index,
}: {
  category: CategoryRef | null;
  index: ReadonlyMap<string, CategoryResponse>;
}) {
  const { t } = useI18n();
  if (category === null) return <span className="text-fg-subtle">{t("products.noCategory")}</span>;
  const deactivated = index.get(category.id)?.status === "deactivated";
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="truncate">{category.name}</span>
      {deactivated ? (
        <Badge size="sm" tone="neutral">
          {t("products.categoryDeactivated")}
        </Badge>
      ) : null}
    </span>
  );
}
