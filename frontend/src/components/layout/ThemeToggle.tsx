import { clsx } from "clsx";
import { Check, Sun } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { useI18n } from "@/lib/i18n/context";
import { useTheme } from "@/lib/theme/context";
import { THEME_PREVIEW, THEMES, type Theme } from "@/lib/theme/theme";

/**
 * Sun button in the header (styled like the 45 px field controls) that opens a compact appearance menu with the
 * four official themes — each with a small colour preview. Choosing one applies it to the whole app at once.
 * The dot on the button is the active theme's brand colour.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const titleId = useId();

  const close = (focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  // Focus the active option when the menu opens; close on a click/tap outside.
  useEffect(() => {
    if (!open) return;
    itemRefs.current[THEMES.indexOf(theme)]?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, theme]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = itemRefs.current;
    const index = items.findIndex((item) => item === document.activeElement);
    const focusAt = (next: number) => items[(next + items.length) % items.length]?.focus();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(items.length - 1);
        break;
      case "Escape":
        event.preventDefault();
        close(true);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const choose = (next: Theme) => {
    setTheme(next);
    close(true);
  };

  return (
    <div ref={rootRef} className={clsx("relative shrink-0", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("theme.open", { theme: t(`theme.${theme}`) })}
        title={t("theme.open", { theme: t(`theme.${theme}`) })}
        data-theme-toggle={theme}
        onClick={() => {
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={clsx(
          "relative flex size-[45px] items-center justify-center rounded-xl border border-field-line bg-field text-fg-nav",
          "transition-[background-color,color] duration-150 ease-out-soft hover:bg-field-hover hover:text-fg",
          open && "bg-field-hover text-fg",
        )}
      >
        <Sun className="size-[19px]" strokeWidth={1.75} aria-hidden />
        <span aria-hidden className="absolute top-[9px] right-[9px] size-[7px] rounded-full bg-brand-400 ring-2 ring-field" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-labelledby={titleId}
          onKeyDown={onMenuKeyDown}
          className="absolute top-[calc(100%+8px)] right-0 z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface-overlay p-2 text-fg shadow-overlay animate-rise-in"
        >
          <p id={titleId} className="px-2.5 pt-1.5 pb-2 text-[12px] font-bold tracking-[0.04em] text-fg-subtle uppercase">
            {t("theme.title")}
          </p>
          <div className="space-y-1">
            {THEMES.map((option, index) => {
              const selected = option === theme;
              return (
                <button
                  key={option}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  data-theme-option={option}
                  onClick={() => {
                    choose(option);
                  }}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-2xl border px-2.5 py-2 text-left transition-colors",
                    "focus-visible:outline-offset-0",
                    selected ? "border-nav-active-line bg-surface-raised" : "border-transparent hover:bg-surface-raised",
                  )}
                >
                  <ThemeSwatch theme={option} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-fg">{t(`theme.${option}`)}</span>
                    <span className="block text-[11px] leading-4 font-medium text-fg-subtle">
                      {t(`theme.${option}.description`)}
                    </span>
                  </span>
                  <Check
                    className={clsx("size-4 shrink-0 text-brand-500", selected ? "opacity-100" : "opacity-0")}
                    strokeWidth={2.5}
                    aria-hidden
                  />
                </button>
              );
            })}
          </div>
          <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-fg-subtle">{t("theme.note")}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Miniature of the theme: sidebar strip, canvas, a card with its primary bar and accent dot. */
function ThemeSwatch({ theme }: { theme: Theme }) {
  const c = THEME_PREVIEW[theme];
  return (
    <span
      aria-hidden
      className="flex h-[36px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-line"
      style={{
        backgroundColor: c.canvas,
        // Mathematics Notebook: a few squares of its grid paper behind the miniature.
        backgroundImage: c.grid
          ? `linear-gradient(to right, ${c.grid} 1px, transparent 1px), linear-gradient(to bottom, ${c.grid} 1px, transparent 1px)`
          : undefined,
        backgroundSize: c.grid ? "6px 6px" : undefined,
      }}
    >
      <span className="h-full w-[14px]" style={{ background: c.sidebar, opacity: c.grid ? 0.7 : undefined }} />
      <span className="relative m-[5px] flex-1 rounded-[4px]" style={{ background: c.card }}>
        <span className="absolute top-[5px] left-[5px] h-[5px] w-[14px] rounded-full" style={{ background: c.primary }} />
        <span className="absolute right-[5px] bottom-[5px] size-[7px] rounded-full" style={{ background: c.accent }} />
      </span>
    </span>
  );
}
