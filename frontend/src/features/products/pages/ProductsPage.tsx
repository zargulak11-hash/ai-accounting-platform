import { clsx } from "clsx";
import { ChevronRight, Package, Plus, Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { useBusinessAccess } from "@/features/business/business-context";
import { useCategoryIndex } from "@/features/categories/api";
import { useUnitLabel } from "@/features/product-units/api";
import { toApiError } from "@/lib/api/errors";
import type {
  CatalogStatusFilter,
  CategoryResponse,
  ProductListParams,
  ProductResponse,
  ProductSort,
} from "@/lib/api/types";
import { formatMoney } from "@/lib/format/money";
import { useI18n } from "@/lib/i18n/context";
import type { MessageKey } from "@/lib/i18n/translate";
import { isUuid, paths } from "@/routes/paths";

import { useProductList } from "../api";
import { BarcodeLookup } from "../BarcodeLookup";
import { CategoryLabel, ProductStatusBadge } from "../ProductBits";

const PAGE_SIZE = 25;
const SEARCH_MAX = 100;
const STATUSES: readonly { value: CatalogStatusFilter; label: MessageKey }[] = [
  { value: "active", label: "catalog.filter.active" },
  { value: "deactivated", label: "catalog.filter.deactivated" },
  { value: "all", label: "catalog.filter.all" },
];
const SORTS: readonly { value: ProductSort; label: MessageKey }[] = [
  { value: "name", label: "products.sort.nameAsc" },
  { value: "-name", label: "products.sort.nameDesc" },
  { value: "-created_at", label: "products.sort.newest" },
  { value: "created_at", label: "products.sort.oldest" },
  { value: "-updated_at", label: "products.sort.updated" },
  { value: "updated_at", label: "products.sort.updatedOldest" },
  { value: "selling_price", label: "products.sort.priceAsc" },
  { value: "-selling_price", label: "products.sort.priceDesc" },
];
type BarcodeFilter = "" | "true" | "false";

function readStatus(value: string | null): CatalogStatusFilter {
  return STATUSES.some((s) => s.value === value) ? (value as CatalogStatusFilter) : "active";
}
function readSort(value: string | null): ProductSort {
  return SORTS.some((s) => s.value === value) ? (value as ProductSort) : "name";
}
function readPage(value: string | null): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page >= 1 ? page : 1;
}
function readCategory(value: string | null): string {
  if (value === null) return "";
  return value === "none" || isUuid(value) ? value : "";
}
function readBarcode(value: string | null): BarcodeFilter {
  return value === "true" || value === "false" ? value : "";
}

/**
 * GET {b}/products — search (name contains · SKU prefix · exact barcode), status, category (incl. "none"),
 * barcode presence, sort and paging; all kept in the URL. Owners and sellers read; only `product_cost:read`
 * shows the purchase price column, only `product:manage` on an active business shows "New product".
 */
export function ProductsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { business, can, canChange } = useBusinessAccess();
  const canSeeCost = can("product_cost:read");
  const canManage = canChange("product:manage");
  const unitLabel = useUnitLabel();
  const { query: categories, index: categoryIndex } = useCategoryIndex(business.id);

  const [searchParams, setSearchParams] = useSearchParams();
  const status = readStatus(searchParams.get("status"));
  const sort = readSort(searchParams.get("sort"));
  const page = readPage(searchParams.get("page"));
  const category = readCategory(searchParams.get("category"));
  const hasBarcode = readBarcode(searchParams.get("barcode"));
  const q = (searchParams.get("q") ?? "").slice(0, SEARCH_MAX);
  const [searchText, setSearchText] = useState(q);

  const update = (changes: Record<string, string | null>) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  };

  // Debounced search → URL (resets to page 1).
  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      update({ q: trimmed, page: null });
    }, 300);
    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `update` is recreated each render; q/searchText drive this
  }, [searchText, q]);

  const params: ProductListParams = {
    page,
    page_size: PAGE_SIZE,
    status,
    sort,
    ...(q ? { q } : {}),
    ...(category ? { category_id: category } : {}),
    ...(hasBarcode ? { has_barcode: hasBarcode === "true" } : {}),
  };
  const list = useProductList(business.id, params, { canSeeCost });
  const total = list.data?.total ?? 0;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;
  const filtered = q !== "" || status !== "active" || category !== "" || hasBarcode !== "";

  // A page after the last one is not an error (items: [], real total): jump to the last page.
  const pastEnd = list.data !== undefined && !list.isPlaceholderData && list.data.items.length === 0 && total > 0 && page > pages;
  useEffect(() => {
    if (pastEnd) update({ page: pages <= 1 ? null : String(pages) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the page is found to be past the end
  }, [pastEnd, pages]);

  const clearFilters = () => {
    setSearchText("");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const categoryOptions = [
    { value: "", label: t("products.filter.allCategories") },
    { value: "none", label: t("products.filter.noCategory") },
    ...(categories.data?.items ?? []).map((item: CategoryResponse) => ({
      value: item.id,
      label: item.status === "active" ? item.name : t("product.field.categoryDeactivated", { name: item.name }),
    })),
  ];
  const open = (product: ProductResponse) => {
    void navigate(paths.product(business.id, product.id));
  };

  return (
    <>
      <PageHeader
        title={t("page.products.title")}
        description={t("products.description")}
        actions={
          canManage ? (
            <Link to={paths.newProduct(business.id)} className={buttonClasses({ className: "w-full sm:w-auto" })}>
              <Plus className="size-3.5" strokeWidth={3} aria-hidden />
              {t("products.new")}
            </Link>
          ) : null
        }
      />

      <BarcodeLookup businessId={business.id} canSeeCost={canSeeCost} canCreate={canManage} />

      <div className="mb-[18px] flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative block w-full lg:max-w-[340px]">
            <span className="sr-only">{t("products.search")}</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden
            />
            <Input
              type="search"
              value={searchText}
              maxLength={SEARCH_MAX}
              placeholder={t("products.search")}
              className="pl-10"
              onChange={(event) => {
                setSearchText(event.target.value);
              }}
            />
          </label>
          <SegmentedFilter
            label={t("catalog.filter.label")}
            value={status}
            options={STATUSES.map((option) => ({ value: option.value, label: t(option.label) }))}
            onChange={(value) => {
              update({ status: value === "active" ? null : value, page: null });
            }}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="sr-only">{t("products.filter.category")}</span>
            <Select
              value={category}
              options={categoryOptions}
              onChange={(event) => {
                update({ category: event.target.value, page: null });
              }}
            />
          </label>
          <label className="block">
            <span className="sr-only">{t("products.filter.barcode")}</span>
            <Select
              value={hasBarcode}
              options={[
                { value: "", label: t("products.filter.anyBarcode") },
                { value: "true", label: t("products.filter.withBarcode") },
                { value: "false", label: t("products.filter.withoutBarcode") },
              ]}
              onChange={(event) => {
                update({ barcode: event.target.value, page: null });
              }}
            />
          </label>
          <label className="block">
            <span className="sr-only">{t("products.sort.label")}</span>
            <Select
              value={sort}
              options={SORTS.map((option) => ({ value: option.value, label: t(option.label) }))}
              onChange={(event) => {
                update({ sort: event.target.value === "name" ? null : event.target.value, page: null });
              }}
            />
          </label>
        </div>
      </div>

      {list.isPending ? (
        <Card className="space-y-3 p-6" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[55px] w-full rounded-2xl" />
          ))}
        </Card>
      ) : list.isError ? (
        <ErrorAlert
          error={toApiError(list.error)}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void list.refetch();
              }}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : list.data.items.length === 0 ? (
        <Card>
          {filtered ? (
            <EmptyState
              icon={SearchX}
              title={t("products.noResults.title")}
              description={t("products.noResults.description")}
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  {t("products.clearFilters")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Package}
              title={t("products.empty.title")}
              description={t(canManage ? "products.empty.ownerDescription" : "products.empty.sellerDescription")}
              action={
                canManage ? (
                  <Link to={paths.newProduct(business.id)} className={buttonClasses()}>
                    <Plus className="size-3.5" strokeWidth={3} aria-hidden />
                    {t("products.empty.action")}
                  </Link>
                ) : undefined
              }
            />
          )}
        </Card>
      ) : (
        <>
          <Card
            aria-labelledby="products-table-title"
            className={clsx("hidden md:block", list.isFetching && "opacity-70 transition-opacity")}
          >
            <h2 id="products-table-title" className="sr-only">
              {t("page.products.title")}
            </h2>
            <Table className={canSeeCost ? "min-w-[900px]" : "min-w-[780px]"}>
              <THead>
                <tr>
                  <TH>{t("products.col.name")}</TH>
                  <TH>{t("products.col.category")}</TH>
                  <TH>{t("products.col.unit")}</TH>
                  <TH className="text-right">{t("products.col.sellingPrice")}</TH>
                  {canSeeCost ? <TH className="text-right">{t("products.col.purchasePrice")}</TH> : null}
                  <TH className="text-center">{t("products.col.barcodes")}</TH>
                  <TH>{t("products.col.status")}</TH>
                </tr>
              </THead>
              <TBody>
                {list.data.items.map((product) => (
                  <TR
                    key={product.id}
                    className="cursor-pointer"
                    onClick={(event) => {
                      if (!(event.target instanceof Element && event.target.closest("a"))) open(product);
                    }}
                  >
                    <TD className="max-w-[320px]">
                      <Link
                        to={paths.product(business.id, product.id)}
                        className="block truncate font-bold text-fg hover:text-link"
                      >
                        {product.name}
                      </Link>
                      {product.sku ? (
                        <p className="truncate text-[11px] font-medium text-fg-subtle">
                          {t("products.sku", { sku: product.sku })}
                        </p>
                      ) : null}
                    </TD>
                    <TD className="max-w-[220px] text-fg-muted">
                      <CategoryLabel category={product.category} index={categoryIndex} />
                    </TD>
                    <TD className="text-fg-muted">{unitLabel(product.unit)}</TD>
                    <TD className="text-right font-bold whitespace-nowrap tabular">
                      {formatMoney(product.selling_price, product.currency)}
                    </TD>
                    {canSeeCost ? (
                      <TD className="text-right whitespace-nowrap text-fg-muted tabular">
                        {product.purchase_price === null ? "—" : formatMoney(product.purchase_price, product.currency)}
                      </TD>
                    ) : null}
                    <TD className="text-center text-fg-muted tabular">{product.barcodes.length}</TD>
                    <TD>
                      <ProductStatusBadge status={product.status} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>

          {/* Mobile (< 768 px): one card per product, no sideways scrolling at 375 px. */}
          <ul className={clsx("space-y-3 md:hidden", list.isFetching && "opacity-70 transition-opacity")}>
            {list.data.items.map((product) => (
              <li key={product.id}>
                <Link
                  to={paths.product(business.id, product.id)}
                  className="group block rounded-card focus-visible:outline-offset-4"
                >
                  <Card className="flex items-center gap-3 p-4 transition-colors group-hover:border-brand-400/30">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-[15px] font-bold text-fg">{product.name}</p>
                        <ProductStatusBadge status={product.status} />
                      </div>
                      <p className="truncate text-[12px] text-fg-muted">
                        {product.category?.name ?? t("products.noCategory")} · {unitLabel(product.unit)}
                        {product.sku ? ` · ${t("products.sku", { sku: product.sku })}` : ""}
                      </p>
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-[16px] font-extrabold text-fg tabular">
                          {formatMoney(product.selling_price, product.currency)}
                        </span>
                        {canSeeCost && product.purchase_price !== null ? (
                          <span className="text-[12px] text-fg-subtle tabular">
                            {t("products.col.purchasePrice")}: {formatMoney(product.purchase_price, product.currency)}
                          </span>
                        ) : null}
                        <span className="text-[12px] text-fg-subtle">
                          {t("products.barcodeCount", { count: product.barcodes.length })}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={page}
            pages={pages}
            label={t("products.pagination", { page, pages })}
            summary={`${t("products.total", { count: total })} · ${t("products.pagination", { page, pages })}`}
            onPage={(next) => {
              update({ page: next <= 1 ? null : String(next) });
            }}
          />
        </>
      )}
    </>
  );
}
