/**
 * DEVELOPMENT ONLY — visual comparison page at /__design.
 *
 * Reproduces the approved reference (frontend/design-reference/) with the real design-system components,
 * using the reference's own SAMPLE text and numbers ("Маълумоти намунавӣ" = "sample data").
 * It is registered only when `import.meta.env.DEV` is true, so it is never part of a production build.
 * Nothing here comes from or goes to the API.
 */
import { Bell, Plus, Sparkle } from "lucide-react";
import { useEffect } from "react";

import { BarChart, ChartLegend } from "@/components/charts/BarChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { Sidebar } from "@/components/layout/Sidebar";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-classes";
import { Card, CardHeader, InsetPanel } from "@/components/ui/Card";
import { DocumentCard } from "@/components/ui/DocumentCard";
import { Input } from "@/components/ui/Input";
import { ListRow } from "@/components/ui/ListRow";
import { StatCard } from "@/components/ui/StatCard";

const SAMPLE_BARS = [
  { label: "Июн", primary: 86, secondary: 55 },
  { label: "Июл", primary: 97, secondary: 60 },
  { label: "Авг", primary: 80, secondary: 56 },
  { label: "Сен", primary: 116, secondary: 72 },
  { label: "Окт", primary: 125, secondary: 76 },
  { label: "Ноя", primary: 141, secondary: 83, highlight: true },
];

export function DesignPreview() {
  useEffect(() => {
    document.title = "Design preview — sample data (dev only)";
  }, []);

  return (
    <div className="min-h-dvh" data-dev-only="design-preview">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-sidebar bg-sidebar bg-sidebar-art lg:block">
        <Sidebar
          label="Design preview navigation"
          items={[
            { to: "/__design", label: "Асосӣ", end: true },
            { to: "/__design/2", label: "Бахши 2" },
            { to: "/__design/3", label: "Бахши 3" },
            { to: "/__design/4", label: "Бахши 4" },
            { to: "/__design/5", label: "Бахши 5" },
            { to: "/__design/settings", label: "Танзимот" },
          ]}
        />
        <p className="absolute bottom-3 left-5 rounded-md bg-gold-900 px-2 py-0.5 text-[10px] font-bold text-gold-400">
          DEV · sample data
        </p>
      </aside>

      <main className="lg:pl-sidebar">
        <div className="w-full px-4 pt-6 pb-10 sm:px-6 lg:pt-[26px] lg:pr-[28px] lg:pl-[33px]">
          <PageHeader
            title="Шоми хуш, Зарина"
            description="Ҷумъа, 26 ноябр · Маълумоти намунавӣ"
            tools={
              <>
                <Input aria-label="Ҷустуҷӯ" placeholder="Ҷустуҷӯ" className="w-full sm:w-[210px]" readOnly />
                <span className="relative flex size-6 items-center justify-center text-fg-nav">
                  <Bell className="size-[19px]" strokeWidth={1.75} aria-hidden />
                  <span className="absolute -top-1.5 -right-1.5 flex size-[15px] items-center justify-center rounded-full bg-gold-fill text-[9px] font-extrabold text-fg-on-gold">
                    3
                  </span>
                </span>
              </>
            }
            actions={
              <Button>
                <Plus className="size-3.5" strokeWidth={3} aria-hidden />
                Сабти нав
              </Button>
            }
          />

          <Card className="grid gap-[22px] px-6 pt-6 pb-[23px] lg:grid-cols-[minmax(0,1fr)_308px] lg:pr-[22px] lg:pl-[25px]">
            <div className="min-w-0">
              <p className="text-[13px] leading-5 font-medium text-fg-muted">Фоидаи моҳ</p>
              <p className="mt-2 flex items-baseline gap-3">
                <span className="text-[52px] leading-[60px] font-extrabold tracking-[-0.03em] text-fg tabular">
                  +42 250
                </span>
                <span className="text-[20px] font-bold text-gold-400">смн</span>
              </p>
              <div className="mt-2.5">
                <Badge>Аз моҳи гузашта 3,1% зиёд</Badge>
              </div>
              <InsetPanel className="mt-[17px] flex min-h-[58px] items-center justify-between gap-3 py-2.5 pr-2.5 pl-[18px]">
                <p className="truncate text-[13px] font-medium text-fg-muted">
                  Аз AI пурсед: «Харҷи октябрро шарҳ деҳ…»
                </p>
                <span className={buttonClasses({ variant: "gold", size: "icon" })}>
                  <Sparkle className="size-4" fill="currentColor" aria-hidden />
                </span>
              </InsetPanel>
            </div>
            <DocumentCard
              className="self-start lg:mt-[-4px]"
              heading="Ҳуҷҷат №0412 · AI"
              corner="14:20"
              lines={[
                { label: "Хариди мол", value: "−680", tone: "danger" },
                { label: "Музди коргар", value: "−150", tone: "danger" },
                { label: "Фурӯш", value: "+950", tone: "brand" },
              ]}
              actions={
                <>
                  <span className={buttonClasses({ variant: "cream", size: "sm", className: "w-[110px]" })}>Рад</span>
                  <span className={buttonClasses({ variant: "documentLink", size: "inline", className: "pr-6" })}>Тасдиқ</span>
                </>
              }
            />
          </Card>

          <div className="mt-[15px] grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Даромади моҳ" value="102 400" unit="смн" note="↑ 6,2% аз моҳи гузашта" />
            <StatCard label="Харҷи моҳ" value="60 150" unit="смн" note="↑ 9,0% аз моҳи гузашта" noteTone="danger" />
            <StatCard label="Фоидаи моҳ" value="42 250" unit="смн" valueTone="gold" note="↑ 3,1% аз моҳи гузашта" />
            <StatCard label="Ҳуҷҷатҳои коркардшуда" value="1 284" note="AI · ин моҳ" noteTone="gold" />
          </div>

          <div className="mt-[18px] grid grid-cols-1 gap-[18px] lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Даромад ва харҷ"
                actions={
                  <ChartLegend
                    items={[
                      { label: "Даромад", tone: "brand" },
                      { label: "Харҷ", tone: "muted" },
                    ]}
                  />
                }
              />
              <div className="px-[34px] pt-1 pb-6">
                <BarChart groups={SAMPLE_BARS} ariaLabel="Sample chart" />
              </div>
            </Card>
            <Card>
              <CardHeader
                title="Фаъолияти охирин"
                actions={<span className={buttonClasses({ variant: "link", size: "inline" })}>Ҳама</span>}
              />
              <div className="space-y-3 px-6 pt-[15px] pb-6">
                <ListRow
                  leading={<Avatar name="Даромад" />}
                  title="Даромад сабт шуд"
                  meta="Имрӯз · 13:05"
                  trailing="+4 200"
                />
                <ListRow
                  leading={<Avatar name="Ҳуҷҷат" tone="gold" />}
                  title="Ҳуҷҷат №0412 коркард шуд"
                  meta="Имрӯз · 14:20"
                  trailing="AI"
                />
                <InsetPanel className="h-[180px]" />
              </div>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
