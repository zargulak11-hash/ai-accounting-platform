import { Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, Outlet } from "react-router";

import { SignOutButton } from "@/features/auth/SignOutButton";
import { useI18n } from "@/lib/i18n/context";
import type { MessageKey } from "@/lib/i18n/translate";
import { paths } from "@/routes/paths";

import { Logo } from "./Logo";
import { Sidebar, type SidebarItem } from "./Sidebar";

export interface NavItem {
  to: string;
  label: MessageKey;
  /** Match the path exactly (for index routes). */
  end?: boolean;
}

const accountItems: readonly NavItem[] = [
  { to: paths.businesses, label: "nav.businesses", end: true },
  { to: paths.account, label: "nav.account" },
];

/**
 * Signed-in layout reproducing the reference: fixed 232 px sidebar (drawer below 1024 px) and a
 * content column with 33 px left / 28 px right padding. Inside a business the sidebar lists the business
 * sections, with "My businesses" / "My account" at the bottom; elsewhere it lists those two.
 */
export function AppShell({
  nav,
  notice,
  children,
}: {
  nav?: readonly NavItem[];
  /** Shown above the page content on every page (e.g. the deactivated-business banner). */
  notice?: ReactNode;
  /** Content to show instead of the nested route (e.g. a not-found state). */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const translate = (items: readonly NavItem[]): SidebarItem[] =>
    items.map((item) => ({ to: item.to, label: t(item.label), end: item.end ?? false }));
  const mainItems = translate(nav ?? accountItems);
  const footerItems = nav ? translate(accountItems) : [];

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand-400 focus:px-3 focus:py-2 focus:font-bold focus:text-fg-inverse"
      >
        {t("app.skipToContent")}
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-sidebar bg-sidebar bg-sidebar-art lg:block">
        <Sidebar
          items={mainItems}
          footerItems={footerItems}
          footer={<SignOutButton appearance="nav" />}
          label={t("nav.main")}
        />
      </aside>

      {drawerOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label={t("nav.closeMenu")}
            className="absolute inset-0 bg-scrim/60 backdrop-blur-sm animate-fade-in"
            onClick={() => {
              setDrawerOpen(false);
            }}
          />
          <aside className="absolute inset-y-0 left-0 w-sidebar max-w-[85vw] bg-sidebar bg-sidebar-art shadow-overlay animate-fade-in">
            <Sidebar
              items={mainItems}
              footerItems={footerItems}
              footer={<SignOutButton appearance="nav" />}
              label={t("nav.main")}
              onNavigate={() => {
                setDrawerOpen(false);
              }}
            />
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-sidebar">
        <div className="flex h-16 items-center justify-between gap-3 bg-sidebar px-4 sm:px-6 lg:hidden">
          <Link to={paths.home} className="rounded-lg">
            <Logo />
          </Link>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen((open) => !open);
            }}
            aria-label={drawerOpen ? t("nav.closeMenu") : t("nav.openMenu")}
            aria-expanded={drawerOpen}
            className="rounded-lg p-2 text-fg-nav hover:bg-tint/[0.04] hover:text-fg"
          >
            {drawerOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>
        <main id="main" className="w-full px-4 pt-6 pb-10 sm:px-6 lg:pt-[26px] lg:pr-[28px] lg:pl-[33px]">
          {notice}
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}
