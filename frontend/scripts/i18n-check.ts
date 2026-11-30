/**
 * Lists message keys that are not yet translated into Tajik (tg) and Russian (ru).
 * Usage: npm run i18n:check   (informational — exits 0; untranslated keys fall back to English)
 *
 * Runs directly with Node's built-in TypeScript support (no extra dependency).
 */
import { en } from "../src/lib/i18n/messages/en.ts";
import { ru } from "../src/lib/i18n/messages/ru.ts";
import { tg } from "../src/lib/i18n/messages/tg.ts";

const allKeys = Object.keys(en);
const catalogs: Record<string, Partial<Record<string, string>>> = { tg, ru };

for (const [language, catalog] of Object.entries(catalogs)) {
  const missing = allKeys.filter((key) => catalog[key] === undefined);
  const unknown = Object.keys(catalog).filter((key) => !(key in en));
  const done = allKeys.length - missing.length;
  console.log(`\n[${language}] ${done}/${allKeys.length} translated, ${missing.length} missing`);
  for (const key of missing) console.log(`  - ${key}`);
  if (unknown.length > 0) {
    console.log(`  Unknown keys (not in en): ${unknown.join(", ")}`);
    process.exitCode = 1;
  }
}
