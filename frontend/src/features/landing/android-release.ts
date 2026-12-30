/**
 * The official Android distribution of the FINLEDIQ app: the one place the website learns how (and whether) the
 * app can be downloaded. Every download button reads `CURRENT_ANDROID_RELEASE`; no component holds a URL itself.
 *
 * Modes:
 * - "apk"         : direct download of the official, release-signed APK from `apkUrl`.
 * - "play"        : the official Google Play listing at `playStoreUrl`.
 * - "unavailable" : no public release yet; the website says the release is being prepared and shows no button.
 *
 * Status (checked 2026-12-24): there is no Google Play listing and no approved public APK URL, and the Android
 * release build is still signed with the debug key. So the mode stays "unavailable".
 *
 * To activate later, change ANDROID_RELEASE only, after the release is verified:
 * - Never use a debug build, a local file, a development server or an unverified store listing.
 * - `version` is the verified public version (for example "1.0.0"), or null to show none.
 * Anything that fails validation below falls back to "unavailable", so a bad value never becomes a broken link.
 */

export type AndroidDistributionMode = "apk" | "play" | "unavailable";

export interface AndroidReleaseConfig {
  mode: AndroidDistributionMode;
  apkUrl: string | null;
  playStoreUrl: string | null;
  version: string | null;
}

export const ANDROID_RELEASE: AndroidReleaseConfig = {
  mode: "unavailable",
  apkUrl: null,
  playStoreUrl: null,
  version: null,
};

/** Android application ID of the FINLEDIQ app (mobile/android/app/build.gradle.kts). A Play link must name it. */
export const ANDROID_APPLICATION_ID = "tj.finlediq.finlediq_mobile";

/** What the website may actually show: a validated link, or nothing. */
export type AndroidRelease =
  | { status: "apk"; url: string; version: string | null }
  | { status: "play"; url: string; version: string | null }
  | { status: "unavailable" };

const UNAVAILABLE: AndroidRelease = { status: "unavailable" };

function parseHttps(value: string | null): URL | null {
  if (typeof value !== "string" || value.trim() === "" || value !== value.trim()) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "") return null;
  return url;
}

/** Local, private-network and development hosts, and bare IP addresses: never a public download destination. */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || /\.(localhost|local|internal|test|example|invalid)$/.test(host)) return true;
  if (!host.includes(".") || host.startsWith("[")) return true; // single-label intranet names, IPv6 literals
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host); // IPv4 literals (127.0.0.1, 10.0.2.2, 192.168.x.x, ...)
}

/** A direct APK link: https, a public named host, a path ending in .apk, and no sign of a debug build. */
export function isValidApkUrl(value: string | null): value is string {
  const url = parseHttps(value);
  if (!url || isPrivateHost(url.hostname)) return false;
  let path: string;
  try {
    path = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return false;
  }
  return path.endsWith(".apk") && !path.includes("debug");
}

/** The official Play listing: https://play.google.com/store/apps/details?id=<FINLEDIQ application ID>. */
export function isValidPlayStoreUrl(value: string | null): value is string {
  const url = parseHttps(value);
  if (!url) return false;
  return (
    url.hostname === "play.google.com" &&
    url.pathname === "/store/apps/details" &&
    url.searchParams.get("id") === ANDROID_APPLICATION_ID
  );
}

/** A public version such as "1.0.0". Anything else (build numbers like "+1", free text) is not shown. */
function verifiedVersion(value: string | null): string | null {
  return typeof value === "string" && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value) ? value : null;
}

/** Turns the configuration into what may be shown. Any missing or invalid value means "unavailable". */
export function resolveAndroidRelease(config: AndroidReleaseConfig): AndroidRelease {
  const version = verifiedVersion(config.version);
  if (config.mode === "apk" && isValidApkUrl(config.apkUrl)) {
    return { status: "apk", url: config.apkUrl, version };
  }
  if (config.mode === "play" && isValidPlayStoreUrl(config.playStoreUrl)) {
    return { status: "play", url: config.playStoreUrl, version };
  }
  return UNAVAILABLE;
}

export const CURRENT_ANDROID_RELEASE: AndroidRelease = resolveAndroidRelease(ANDROID_RELEASE);
