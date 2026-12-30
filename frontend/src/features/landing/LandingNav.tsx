import { Menu, X } from "lucide-react";
import { useEffect, useId, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";

import { paths } from "@/routes/paths";

import { LandingLanguageSelect } from "./LandingLanguageSelect";
import { LandingBrandLogo } from "./LandingBrandLogo";
import { useLandingText } from "./landing-i18n";
import { NAV_ITEMS, scrollToSection, SECTION_IDS } from "./landing-nav";

/**
 * Width from which the menu is shown inline in the header. Below it the menu button is used: six section links,
 * the language switch and two buttons do not fit on one line in Tajik (the longest labels) under 1200 px.
 * Keep in step with the `min-[1200px]:` classes below.
 */
const DESKTOP_NAV_MIN_WIDTH = 1200;

export function LandingNav() {
  const { lt } = useLandingText();
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= DESKTOP_NAV_MIN_WIDTH) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  /**
   * In-page link that also closes the mobile menu (section links, "Get started" → download). The open
   * menu sits inside the sticky header, so it is closed (and rendered closed) before the scroll target is measured:
   * otherwise the page moves up by the menu's height once it closes and the section heading ends up off screen.
   */
  const go = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    flushSync(() => {
      setOpen(false);
    });
    scrollToSection(event, id);
  };

  const links = NAV_ITEMS.map(({ id, label }) => (
    <li key={id}>
      <a href={`#${id}`} className="lp-nav-link" onClick={go(id)}>
        {lt(label)}
      </a>
    </li>
  ));

  return (
    <header className="lp-header">
      <nav
        aria-label={lt("nav.label")}
        className="mx-auto flex h-[72px] max-w-[1240px] items-center gap-4 px-5 sm:px-8 min-[1200px]:gap-3"
      >
        <a
          href="#top"
          aria-label={lt("nav.home")}
          className="shrink-0 rounded-xl"
          onClick={(event) => scrollToSection(event, "top")}
        >
          <LandingBrandLogo />
        </a>

        <ul className="mx-auto hidden items-center gap-0.5 min-[1200px]:flex">{links}</ul>

        <div className="ml-auto hidden items-center gap-3 min-[1200px]:ml-0 min-[1200px]:flex">
          <LandingLanguageSelect />
          <Link to={paths.login} className="lp-btn lp-btn-ghost">
            {lt("nav.login")}
          </Link>
          <a href={`#${SECTION_IDS.download}`} className="lp-btn lp-btn-primary" onClick={go(SECTION_IDS.download)}>
            {lt("nav.getStarted")}
          </a>
        </div>

        <button
          type="button"
          className="lp-icon-btn ml-auto min-[1200px]:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={open ? lt("nav.closeMenu") : lt("nav.openMenu")}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </nav>

      <div id={menuId} hidden={!open} className="lp-mobile-menu min-[1200px]:hidden">
        <ul className="flex flex-col gap-1">{links}</ul>
        <div className="mt-4 flex flex-col gap-3 border-t border-(--fq-ink)/8 pt-4">
          <LandingLanguageSelect className="self-start" />
          <div className="grid grid-cols-2 gap-3">
            <Link to={paths.login} className="lp-btn lp-btn-ghost" onClick={() => setOpen(false)}>
              {lt("nav.login")}
            </Link>
            <a href={`#${SECTION_IDS.download}`} className="lp-btn lp-btn-primary" onClick={go(SECTION_IDS.download)}>
              {lt("nav.getStarted")}
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}
