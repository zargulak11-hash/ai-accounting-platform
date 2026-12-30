import { createContext, use } from "react";

import type { Theme } from "./theme";

export interface ThemeContextValue {
  theme: Theme;
  /** Applies the appearance immediately and saves it (for the signed-in user, if any, and this device). */
  setTheme: (theme: Theme) => void;
  /**
   * Called when a user signs in (their id) or the signed-in area is left (null). Loads that user's own saved
   * appearance — Violet if they never chose one — so preferences never leak between accounts.
   */
  bindUser: (userId: string | null) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const value = use(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside <ThemeProvider>.");
  return value;
}
