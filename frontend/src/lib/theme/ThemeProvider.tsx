import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { ThemeContext, type ThemeContextValue } from "./context";
import {
  applyTheme,
  clearStoredTheme,
  DEFAULT_THEME,
  DEVICE_THEME_KEY,
  readStoredTheme,
  storeTheme,
  userThemeKey,
  type Theme,
} from "./theme";

/** Fallback cross-fade (browsers without the View Transitions API); matches the CSS in index.css. */
const SWITCHING_CLASS = "theme-switching";
const SWITCH_MS = 320;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * `pinnedTheme`: always show this theme and ignore saved choices (the app passes it while the theme switch is hidden,
 * see THEME_SWITCHER_ENABLED). Nothing is read from or written to storage for it.
 */
export function ThemeProvider({
  children,
  initialTheme,
  pinnedTheme,
}: {
  children: ReactNode;
  initialTheme?: Theme;
  pinnedTheme?: Theme;
}) {
  const [storedTheme, setThemeState] = useState<Theme>(() => initialTheme ?? readStoredTheme() ?? DEFAULT_THEME);
  const theme = pinnedTheme ?? storedTheme;
  const userKey = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  // Keeps <html> in step. Storage is written only for real choices (setTheme / bindUser), never for the default.
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setTheme = useCallback((next: Theme) => {
    if (userKey.current) storeTheme(next, userKey.current);
    storeTheme(next, DEVICE_THEME_KEY);
    const commit = () => {
      flushSync(() => {
        setThemeState(next);
      });
      applyTheme(next);
    };

    if (prefersReducedMotion()) {
      commit();
      return;
    }
    // Whole-page cross-fade, including gradients.
    if (typeof document.startViewTransition === "function") {
      document.startViewTransition(commit);
      return;
    }
    const root = document.documentElement;
    root.classList.add(SWITCHING_CLASS);
    commit();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      root.classList.remove(SWITCHING_CLASS);
    }, SWITCH_MS);
  }, []);

  const bindUser = useCallback((userId: string | null) => {
    if (userId === null) {
      // Leaving the signed-in area: keep what is on screen; the next user loads their own choice.
      userKey.current = null;
      return;
    }
    const key = userThemeKey(userId);
    userKey.current = key;
    const saved = readStoredTheme(key);
    // The device key mirrors this user so a reload paints their appearance first (no flash of another user's).
    if (saved) storeTheme(saved, DEVICE_THEME_KEY);
    else clearStoredTheme(DEVICE_THEME_KEY);
    setThemeState(saved ?? DEFAULT_THEME);
  }, []);

  const value = useMemo<ThemeContextValue>(() => ({ theme, setTheme, bindUser }), [theme, setTheme, bindUser]);

  return <ThemeContext value={value}>{children}</ThemeContext>;
}
