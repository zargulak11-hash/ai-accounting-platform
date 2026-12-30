import { KeyRound, ShieldCheck, Store } from "lucide-react";
import { Outlet } from "react-router";

import { useI18n } from "@/lib/i18n/context";
import { THEME_SWITCHER_ENABLED } from "@/lib/theme/theme";

import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Sign-in / sign-up / set-password layout in the reference language:
 * a #07160f brand panel (same surface and logo position as the sidebar) and the form column on the
 * canvas, with the 210 px field-style language selector and the theme switch at the top right.
 */
export function AuthLayout() {
  const { t } = useI18n();
  const points = [
    { icon: KeyRound, text: t("auth.panel.point1") },
    { icon: Store, text: t("auth.panel.point2") },
    { icon: ShieldCheck, text: t("auth.panel.point3") },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(380px,0.85fr)_minmax(0,1fr)]">
      <aside className="hidden bg-sidebar bg-sidebar-art lg:flex lg:flex-col lg:justify-between lg:px-10 lg:pt-[25px] lg:pb-10">
        <Logo />
        <div className="max-w-md space-y-8">
          <h2 className="text-[30px] leading-[38px] font-extrabold tracking-[-0.02em] text-fg">
            {t("auth.panel.title")}
          </h2>
          <ul className="space-y-3">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex min-h-[55px] items-center gap-3 rounded-2xl bg-surface-raised px-[13px] py-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-800">
                  <Icon className="size-4 text-brand-500" aria-hidden />
                </span>
                <span className="text-[13px] font-semibold text-fg">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[12px] font-medium text-fg-teal">{t("app.tagline")}</p>
      </aside>

      <div className="flex flex-col px-4 pt-6 pb-8 sm:px-8 lg:pt-[33px]">
        {/* Wraps instead of overflowing on very narrow phones. */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <span className="lg:invisible">
            <Logo />
          </span>
          <div className="flex items-center gap-2 sm:gap-4">
            <LanguageSwitcher className="w-[124px] sm:w-[210px]" />
            {THEME_SWITCHER_ENABLED ? <ThemeToggle /> : null}
          </div>
        </header>
        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[440px] animate-rise-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
