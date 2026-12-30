import { clsx } from "clsx";
import type { MouseEvent, ReactNode } from "react";
import { Link, NavLink } from "react-router";

import { paths } from "@/routes/paths";

import { Logo } from "./Logo";

export interface SidebarItem {
  to: string;
  /** Already translated text. */
  label: string;
  /** Match the path exactly (for index routes). */
  end?: boolean;
}

/**
 * Reference sidebar: 232 px, solid #07160f, text-only items 50 px apart.
 * Active item: 192×43 pill, #102c20 fill, 1 px #1e4a37 border, radius 10, white semibold text.
 */
const itemClasses = ({ isActive }: { isActive: boolean }) =>
  clsx(
    "flex h-[43px] items-center rounded-lg border px-[15px] text-[15px] transition-colors",
    isActive
      ? "border-nav-active-line bg-nav-active font-bold text-nav-active-fg"
      : "border-transparent font-medium text-fg-nav hover:bg-tint/[0.03] hover:text-fg",
  );

export function Sidebar({
  items,
  footerItems = [],
  footer,
  label,
  onNavigate,
}: {
  items: readonly SidebarItem[];
  footerItems?: readonly SidebarItem[];
  /** Extra controls at the very bottom (e.g. sign out). */
  footer?: ReactNode;
  /** Accessible name of the navigation landmark. */
  label: string;
  /** Called when a link is chosen (closes the mobile drawer). */
  onNavigate?: () => void;
}) {
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (onNavigate && event.target instanceof Element && event.target.closest("a")) onNavigate();
  };

  return (
    // Click delegation: any link inside closes the drawer (Enter on a link also fires click).
    <div className="flex h-full flex-col px-5 pt-[25px] pb-6" onClick={handleClick}>
      <Link to={paths.home} className="self-start rounded-lg">
        <Logo />
      </Link>
      <nav aria-label={label} className="mt-[35px] flex flex-1 flex-col justify-between gap-6">
        <ul className="space-y-[7px]">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end ?? false} className={itemClasses}>
                <span className="truncate">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        {footerItems.length > 0 || footer ? (
          <div className="space-y-[7px] border-t border-tint/[0.05] pt-4">
            {footerItems.length > 0 ? (
              <ul className="space-y-[7px]">
                {footerItems.map((item) => (
                  <li key={item.to}>
                    <NavLink to={item.to} end={item.end ?? false} className={itemClasses}>
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            ) : null}
            {footer}
          </div>
        ) : null}
      </nav>
    </div>
  );
}
