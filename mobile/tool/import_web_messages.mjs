// Imports the FINLEDIQ Web app's message catalogs (tg / ru / en) into this app's ARB files.
//
// The Web catalogs are the source of truth for wording and keys. This script only READS them (Node 22.6+ can
// import the TypeScript files directly) and writes lib/l10n/app_<lang>.arb here. Keys are kept exactly
// ("auth.login.title"), placeholders stay "{name}". Run `dart run tool/generate_messages.dart` afterwards.
//
// Usage (from the mobile/ folder):
//   node tool/import_web_messages.mjs <path-to-web-frontend>/src/lib/i18n/messages
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const source = process.argv[2];
if (!source) {
  console.error("Usage: node tool/import_web_messages.mjs <web>/src/lib/i18n/messages");
  process.exit(1);
}

const load = async (lang) => (await import(pathToFileURL(resolve(source, `${lang}.ts`)).href))[lang];
const catalogs = { en: await load("en"), ru: await load("ru"), tg: await load("tg") };
const englishKeys = Object.keys(catalogs.en);

for (const [lang, messages] of Object.entries(catalogs)) {
  const unknown = Object.keys(messages).filter((key) => !(key in catalogs.en));
  if (unknown.length > 0) throw new Error(`${lang} has keys that English does not have: ${unknown.join(", ")}`);
  const arb = { "@@locale": lang };
  // English order for every language, so the files diff cleanly. Missing keys are left out (English fallback).
  for (const key of englishKeys) if (messages[key] !== undefined) arb[key] = messages[key];
  const out = join("lib", "l10n", `app_${lang}.arb`);
  writeFileSync(out, `${JSON.stringify(arb, null, 2)}\n`, "utf8");
  console.log(`${out}: ${Object.keys(arb).length - 1} messages`);
}
