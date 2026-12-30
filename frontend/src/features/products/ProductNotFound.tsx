import { PackageX } from "lucide-react";
import { Link } from "react-router";

import { buttonClasses } from "@/components/ui/button-classes";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useBusinessAccess } from "@/features/business/business-context";
import { useI18n } from "@/lib/i18n/context";
import { paths } from "@/routes/paths";

/** 404 NOT_FOUND for a product (does not exist, or belongs to another business — never revealed). */
export function ProductNotFound() {
  const { t } = useI18n();
  const { business } = useBusinessAccess();
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        icon={PackageX}
        title={t("product.notFound.title")}
        description={t("product.notFound.description")}
        action={
          <Link to={paths.products(business.id)} className={buttonClasses({ variant: "secondary" })}>
            {t("product.backToList")}
          </Link>
        }
      />
    </Card>
  );
}
