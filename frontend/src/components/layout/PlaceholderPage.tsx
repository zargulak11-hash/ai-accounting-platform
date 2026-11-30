import { Hammer } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useI18n } from "@/lib/i18n/context";
import type { MessageKey } from "@/lib/i18n/translate";

import { PageHeader } from "./PageHeader";

/** Scaffolding only: marks a route whose screen is implemented in a later phase. */
export function PlaceholderPage({
  title,
  phase,
  bare = false,
  description,
}: {
  title: MessageKey;
  phase: string;
  bare?: boolean;
  description?: string;
}) {
  const { t } = useI18n();
  const body = (
    <EmptyState icon={Hammer} title={t(title)} description={t("page.placeholder.description", { phase })} />
  );
  if (bare) return <Card>{body}</Card>;
  return (
    <>
      <PageHeader title={t(title)} description={description} />
      <Card>{body}</Card>
    </>
  );
}
