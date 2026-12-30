/**
 * The five official FINLEDIQ appearances. Violet (violet / white, the public website's identity) is the default for
 * everyone without a saved choice; Emerald Green and the other three are alternatives.
 * The colours themselves live in src/styles/index.css (one token set per theme); this module only decides
 * which set is active by putting `data-theme` on <html>.
 *
 * Preferences are kept in this browser only (localStorage) and never sent to the API:
 *  - per signed-in user, under a key derived from a one-way hash of the user id, so one person's choice never
 *    changes another person's appearance on a shared device;
 *  - the last appearance shown on this device, used before sign-in and to paint the first frame without a flash
 *    (public/theme-init.js reads it — keep DEVICE_THEME_KEY and the theme ids there in sync with this file).
 */
export const THEMES = ["violet", "emerald", "champagne", "emerald-champagne", "notebook"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = "violet";

/**
 * The theme switch is hidden: every page uses the Violet (dark violet / white) appearance, whatever was saved before.
 * The other token sets and the switch itself stay in the code; set this to true to offer them again
 * (and keep `switcherEnabled` in public/theme-init.js in sync).
 */
export const THEME_SWITCHER_ENABLED = false as boolean;
export const DEVICE_THEME_KEY = "finlediq.theme";
const USER_THEME_KEY_PREFIX = "finlediq.theme.u.";

/** Browser chrome colour (mobile address bar) and native-control scheme per theme. */
const THEME_META: Record<Theme, { color: string; scheme: "dark" | "light" }> = {
  violet: { color: "#0a0822", scheme: "dark" },
  emerald: { color: "#07160f", scheme: "dark" },
  champagne: { color: "#efe4d2", scheme: "light" },
  "emerald-champagne": { color: "#f3ede1", scheme: "light" },
  notebook: { color: "#f8faff", scheme: "light" },
};

/**
 * Fixed colours for the small previews in the theme selector. They describe each theme (they must not follow
 * the active theme), so they are data here rather than tokens.
 */
export const THEME_PREVIEW: Record<
  Theme,
  { sidebar: string; canvas: string; card: string; primary: string; accent: string; grid?: string }
> = {
  violet: { sidebar: "#0a0822", canvas: "#120f3b", card: "#1d1953", primary: "#6d4aff", accent: "#7fb0ff" },
  emerald: { sidebar: "#07160f", canvas: "#0e251b", card: "#1c372b", primary: "#5fe3b0", accent: "#f5b84a" },
  champagne: { sidebar: "#efe4d2", canvas: "#f5efe4", card: "#fff9f0", primary: "#c9a66b", accent: "#85612a" },
  "emerald-champagne": { sidebar: "#f3ede1", canvas: "#f6f1e7", card: "#fffcf6", primary: "#2f6b4f", accent: "#c9a66b" },
  notebook: { sidebar: "#fbfcff", canvas: "#f8faff", card: "#ffffff", primary: "#101d4b", accent: "#ffd93d", grid: "#cbd9f5" },
};

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/** cyrb53 — a fast one-way 53-bit string hash; keeps raw account ids out of localStorage keys. */
function hashId(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function userThemeKey(userId: string): string {
  return `${USER_THEME_KEY_PREFIX}${hashId(userId)}`;
}

export function readStoredTheme(key: string = DEVICE_THEME_KEY): Theme | null {
  try {
    const value = window.localStorage.getItem(key);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeTheme(theme: Theme, key: string = DEVICE_THEME_KEY): void {
  try {
    window.localStorage.setItem(key, theme);
  } catch {
    // Storage unavailable (private mode / blocked): the choice simply lasts for this page only.
  }
}

export function clearStoredTheme(key: string = DEVICE_THEME_KEY): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

/** Puts the theme on <html> and keeps the browser's colour-scheme hints in step. */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  const meta = THEME_META[theme];
  root.dataset.theme = theme;
  root.style.colorScheme = meta.scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", meta.color);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", meta.scheme);
}
