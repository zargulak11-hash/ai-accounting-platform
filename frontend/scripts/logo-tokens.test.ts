import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * The FINLEDIQ logo is theme-aware: "FINLED" takes --color-logo-wordmark and "IQ" takes
 * --color-logo-iq-from → --color-logo-iq-to (src/styles/index.css, brand-wordmark utility).
 * Vitest runs with css: false and jsdom does not compute stylesheets, so these checks read the
 * declarations from the stylesheet source and resolve them the way the cascade does: a theme block's
 * value, or else the @theme base (Emerald), with var(--fq-*) taken from the brand palette.
 */

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const css = read("../src/styles/index.css");

const THEMES = ["violet", "emerald", "champagne", "emerald-champagne", "notebook"] as const;
type ThemeId = (typeof THEMES)[number];

function block(start: number): string {
  if (start < 0) throw new Error("block not found");
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("unbalanced block");
}

function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1] ?? "", (m[2] ?? "").trim());
  return out;
}

const layerBase = css.indexOf("@layer base");
const after = (selector: string) => css.indexOf(selector, layerBase); // skip the header comment's mentions
const base = declarations(block(css.indexOf("@theme {")));
const palette = declarations(block(after(":root {")));
const themeBlocks: Record<ThemeId, Map<string, string>> = {
  emerald: new Map(), // the @theme base
  violet: declarations(block(after(':root[data-theme="violet"]'))),
  champagne: declarations(block(after(':root[data-theme="champagne"] {'))),
  "emerald-champagne": declarations(block(after(':root[data-theme="emerald-champagne"] {'))),
  notebook: declarations(block(after(':root[data-theme="notebook"] {'))),
};

function resolve(theme: ThemeId, name: string, depth = 0): string {
  if (depth > 8) throw new Error(`cycle resolving ${name}`);
  const raw = themeBlocks[theme].get(name) ?? base.get(name) ?? palette.get(name);
  if (raw === undefined) throw new Error(`${name} is not defined for ${theme}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(raw)?.[1];
  return ref ? resolve(theme, ref, depth + 1) : raw.toLowerCase();
}

function luminance(hex: string): number {
  const digits = /^#([0-9a-f]{6})$/.exec(hex)?.[1];
  if (!digits) throw new Error(`expected a #rrggbb colour, got ${hex}`);
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => {
    const c = parseInt(digits.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const logo = (theme: ThemeId) => ({
  wordmark: resolve(theme, "--color-logo-wordmark"),
  iqFrom: resolve(theme, "--color-logo-iq-from"),
  iqTo: resolve(theme, "--color-logo-iq-to"),
});

describe("adaptive logo tokens", () => {
  it("covers exactly the app's five themes", () => {
    expect(read("../src/lib/theme/theme.ts")).toContain(
      `THEMES = [${THEMES.map((theme) => `"${theme}"`).join(", ")}]`,
    );
  });

  it("defines the wordmark and IQ tokens in every theme", () => {
    for (const theme of THEMES) {
      const t = logo(theme);
      expect(t.wordmark).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.iqFrom).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.iqTo).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("keeps the artwork's original violet → blue IQ on the pale-blue Notebook theme", () => {
    expect(logo("notebook")).toMatchObject({ iqFrom: "#8b3ff0", iqTo: "#2f7bf5" });
  });

  it("lightens IQ on the dark Violet and Emerald surfaces and deepens it on the warm cream themes", () => {
    for (const theme of ["violet", "emerald"] as const) {
      expect(logo(theme)).toMatchObject({ iqFrom: "#a78bfa", iqTo: "#60a5fa" });
    }
    for (const theme of ["champagne", "emerald-champagne"] as const) {
      expect(logo(theme)).toMatchObject({ iqFrom: "#7432e0", iqTo: "#2563eb" });
    }
  });

  it("is not one universal colour: the wordmark follows each theme's text colour", () => {
    for (const theme of THEMES) expect(logo(theme).wordmark).toBe(resolve(theme, "--color-fg"));
    expect(new Set(THEMES.map((theme) => logo(theme).wordmark)).size).toBe(5);
  });

  it("stays legible on every surface the app logo sits on (sidebar and canvas)", () => {
    for (const theme of THEMES) {
      const t = logo(theme);
      for (const surface of ["--color-sidebar", "--color-canvas"]) {
        const bg = resolve(theme, surface);
        expect(contrast(t.wordmark, bg), `${theme} wordmark on ${surface}`).toBeGreaterThanOrEqual(7);
        expect(contrast(t.iqFrom, bg), `${theme} IQ start on ${surface}`).toBeGreaterThanOrEqual(3.5);
        expect(contrast(t.iqTo, bg), `${theme} IQ end on ${surface}`).toBeGreaterThanOrEqual(3.5);
      }
    }
  });

  it("points the landing logo's IQ at the same palette tokens, with the artwork's original colours", () => {
    const landing = read("../src/features/landing/landing.css");
    const wordmark = landing.slice(landing.indexOf(".lp-brand-wordmark {"));
    expect(wordmark).toMatch(/var\(--fq-logo-iq-from\) 76%[\s\S]*var\(--fq-logo-iq-to\) 100%/);
    expect(palette.get("--fq-logo-iq-from")).toBe("#8b3ff0");
    expect(palette.get("--fq-logo-iq-to")).toBe("#2f7bf5");
  });
});
