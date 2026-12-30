import { AlertTriangle, ArrowRight, Plus, ScanLine, X } from "lucide-react";
import { useId, useState, type SyntheticEvent } from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card } from "@/components/ui/Card";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { Input } from "@/components/ui/Input";
import { toApiError, type ApiError } from "@/lib/api/errors";
import type { ProductResponse } from "@/lib/api/types";
import { formatMoney } from "@/lib/format/money";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

import { useBarcodeLookup } from "./api";
import { ProductStatusBadge } from "./ProductBits";
import { cleanBarcode } from "./schemas";

type Result =
  | { kind: "found"; barcode: string; product: ProductResponse }
  | { kind: "notFound"; barcode: string }
  | { kind: "invalid" }
  | { kind: "error"; error: ApiError };

/**
 * GET {b}/products/lookup?barcode= — a text field for USB/Bluetooth scanners (they type the code and press
 * Enter) or manual typing. Camera scanning is not part of Module 02.
 *  - 200 → product summary (deactivated products are returned too, with a clear notice);
 *  - 404 BARCODE_NOT_FOUND → message; owners (product:manage on an active business) may create the product;
 *  - the format is checked before calling (`^[!-~]{1,64}$` after trimming), so 422 is rare.
 */
export function BarcodeLookup({
  businessId,
  canSeeCost,
  canCreate,
}: {
  businessId: string;
  canSeeCost: boolean;
  canCreate: boolean;
}) {
  const { t } = useI18n();
  const lookup = useBarcodeLookup(businessId, { canSeeCost });
  const inputId = useId();
  const hintId = useId();
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const barcode = cleanBarcode(code);
    if (barcode === null) {
      setResult({ kind: "invalid" });
      return;
    }
    setPending(true);
    try {
      const product = await lookup(barcode);
      setResult({ kind: "found", barcode, product });
    } catch (error) {
      const apiError = toApiError(error);
      setResult(apiError.code === "BARCODE_NOT_FOUND" ? { kind: "notFound", barcode } : { kind: "error", error: apiError });
    } finally {
      setPending(false);
    }
  };

  const clear = () => {
    setResult(null);
    setCode("");
  };

  return (
    <Card className="mb-[18px] p-5 sm:p-6" aria-labelledby={`${inputId}-title`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-brand-500">
            <ScanLine className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 id={`${inputId}-title`} className="text-[15px] font-bold text-fg">
              {t("lookup.title")}
            </h2>
            <p id={hintId} className="text-[12px] text-fg-muted">
              {t("lookup.description")}
            </p>
          </div>
        </div>
        <form onSubmit={(event) => void submit(event)} noValidate className="flex w-full gap-2 lg:max-w-[420px]">
          <label htmlFor={inputId} className="sr-only">
            {t("lookup.label")}
          </label>
          <Input
            id={inputId}
            value={code}
            maxLength={256}
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            aria-describedby={hintId}
            invalid={result?.kind === "invalid"}
            placeholder={t("lookup.placeholder")}
            className="font-mono tabular"
            onChange={(event) => {
              setCode(event.target.value);
              if (result?.kind === "invalid") setResult(null);
            }}
          />
          <Button type="submit" variant="secondary" loading={pending}>
            {t("lookup.submit")}
          </Button>
        </form>
      </div>

      <div aria-live="polite">
        {result?.kind === "invalid" ? (
          <p className="mt-3 text-xs text-danger animate-fade-in">{t("validation.barcode.format")}</p>
        ) : null}
        {result?.kind === "error" ? <ErrorAlert error={result.error} className="mt-4" /> : null}
        {result?.kind === "notFound" ? (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-surface-raised px-4 py-3.5 animate-fade-in sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] font-medium text-fg">
              {t("lookup.notFound", { barcode: result.barcode })}
            </p>
            <div className="flex gap-2">
              {canCreate ? (
                <Link to={paths.newProduct(businessId, result.barcode)} className={buttonClasses({ size: "sm" })}>
                  <Plus className="size-3.5" strokeWidth={3} aria-hidden />
                  {t("lookup.create")}
                </Link>
              ) : null}
              <Button size="icon" variant="ghost" className="size-[34px]" aria-label={t("lookup.clear")} onClick={clear}>
                <X className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}
        {result?.kind === "found" ? (
          <div className="mt-4 rounded-2xl bg-surface-raised px-4 py-3.5 animate-fade-in">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-fg-subtle">{t("lookup.found", { barcode: result.barcode })}</p>
                <p className="truncate text-[15px] font-bold text-fg">{result.product.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-extrabold text-fg tabular">
                    {formatMoney(result.product.selling_price, result.product.currency)}
                  </span>
                  <ProductStatusBadge status={result.product.status} />
                </div>
              </div>
              <div className="flex gap-2">
                <Link
                  to={paths.product(businessId, result.product.id)}
                  className={buttonClasses({ size: "sm", variant: "secondary" })}
                >
                  {t("lookup.open")}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
                <Button size="icon" variant="ghost" className="size-[34px]" aria-label={t("lookup.clear")} onClick={clear}>
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
            {result.product.status === "deactivated" ? (
              <p className="mt-3 flex items-center gap-2 text-[12px] font-semibold text-danger">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                {t("lookup.deactivated")}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
