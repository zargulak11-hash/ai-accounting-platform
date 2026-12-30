import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Language } from "@/lib/api/types";
import { I18nProvider } from "@/lib/i18n/I18nProvider";

import {
  ANDROID_APPLICATION_ID,
  ANDROID_RELEASE,
  CURRENT_ANDROID_RELEASE,
  isValidApkUrl,
  isValidPlayStoreUrl,
  resolveAndroidRelease,
  type AndroidRelease,
  type AndroidReleaseConfig,
} from "./android-release";
import { DownloadSection, FaqSection } from "./LandingSections";
import { landingEn, type LandingKey, type LandingMessages } from "./messages/en";
import { landingRu } from "./messages/ru";
import { landingTg } from "./messages/tg";

const PLAY_URL = `https://play.google.com/store/apps/details?id=${ANDROID_APPLICATION_ID}`;
const APK_URL = "https://downloads.finlediq.tj/android/finlediq-1.0.0.apk";
const config = (patch: Partial<AndroidReleaseConfig>): AndroidReleaseConfig => ({
  mode: "unavailable",
  apkUrl: null,
  playStoreUrl: null,
  version: null,
  ...patch,
});

describe("android release configuration", () => {
  it("is not available today: no verified APK or Play listing exists yet", () => {
    expect(ANDROID_RELEASE).toEqual({ mode: "unavailable", apkUrl: null, playStoreUrl: null, version: null });
    expect(CURRENT_ANDROID_RELEASE).toEqual({ status: "unavailable" });
  });

  it("activates a valid official APK or Play listing, with a verified version only", () => {
    expect(resolveAndroidRelease(config({ mode: "apk", apkUrl: APK_URL, version: "1.0.0" }))).toEqual({
      status: "apk",
      url: APK_URL,
      version: "1.0.0",
    });
    expect(resolveAndroidRelease(config({ mode: "play", playStoreUrl: PLAY_URL, version: "1.0.0+1" }))).toEqual({
      status: "play",
      url: PLAY_URL,
      version: null,
    });
    expect(resolveAndroidRelease(config({ mode: "play", playStoreUrl: PLAY_URL, version: "soon" }))).toMatchObject({
      version: null,
    });
  });

  it("falls back to unavailable when the URL of the chosen mode is empty, missing or invalid", () => {
    for (const apkUrl of [null, "", "   ", "not a url", "http://downloads.finlediq.tj/app.apk"]) {
      expect(resolveAndroidRelease(config({ mode: "apk", apkUrl }))).toEqual({ status: "unavailable" });
    }
    for (const playStoreUrl of [null, "", "https://play.google.com/store/apps/details?id=com.other.app"]) {
      expect(resolveAndroidRelease(config({ mode: "play", playStoreUrl }))).toEqual({ status: "unavailable" });
    }
    // A URL for the other mode does not count.
    expect(resolveAndroidRelease(config({ mode: "apk", playStoreUrl: PLAY_URL }))).toEqual({ status: "unavailable" });
    expect(resolveAndroidRelease(config({ mode: "play", apkUrl: APK_URL }))).toEqual({ status: "unavailable" });
    expect(resolveAndroidRelease(config({ apkUrl: APK_URL, playStoreUrl: PLAY_URL }))).toEqual({
      status: "unavailable",
    });
  });

  it("rejects debug builds, local and development hosts, and non-APK files", () => {
    for (const url of [
      "https://downloads.finlediq.tj/app-debug.apk",
      "https://downloads.finlediq.tj/debug/finlediq.apk",
      "https://downloads.finlediq.tj/app-%44ebug.apk",
      "https://localhost/finlediq.apk",
      "https://127.0.0.1/finlediq.apk",
      "https://10.0.2.2/finlediq.apk",
      "https://192.168.1.20/finlediq.apk",
      "https://[::1]/finlediq.apk",
      "https://myserver/finlediq.apk",
      "https://build.local/finlediq.apk",
      "https://downloads.finlediq.tj:8443/finlediq.apk",
      "https://user:secret@downloads.finlediq.tj/finlediq.apk",
      "https://downloads.finlediq.tj/finlediq.aab",
      "https://downloads.finlediq.tj/finlediq.zip",
      "https://downloads.finlediq.tj/",
      "file:///C:/build/app-release.apk",
      "javascript:alert(1)//.apk",
      "/android/finlediq.apk",
    ]) {
      expect(isValidApkUrl(url), url).toBe(false);
    }
    expect(isValidApkUrl(APK_URL)).toBe(true);
    expect(isValidApkUrl("https://cdn.example.org/releases/FINLEDIQ-1.0.0-release.APK?sig=abc")).toBe(true);
  });

  it("accepts only the official Play listing of the FINLEDIQ application ID", () => {
    expect(isValidPlayStoreUrl(PLAY_URL)).toBe(true);
    expect(isValidPlayStoreUrl(`${PLAY_URL}&hl=ru`)).toBe(true);
    for (const url of [
      `http://play.google.com/store/apps/details?id=${ANDROID_APPLICATION_ID}`,
      `https://play.google.com.evil.example/store/apps/details?id=${ANDROID_APPLICATION_ID}`,
      `https://google.com/store/apps/details?id=${ANDROID_APPLICATION_ID}`,
      `https://play.google.com/store/search?q=finlediq`,
      `https://play.google.com/store/apps/details`,
      `https://play.google.com/store/apps/details?id=${ANDROID_APPLICATION_ID}.debug`,
      `market://details?id=${ANDROID_APPLICATION_ID}`,
    ]) {
      expect(isValidPlayStoreUrl(url), url).toBe(false);
    }
  });
});

const catalogs: Record<Language, LandingMessages> = { en: landingEn, ru: landingRu, tg: landingTg };

function renderDownload(release: AndroidRelease, language: Language = "en") {
  render(
    <I18nProvider initialLanguage={language}>
      <DownloadSection release={release} />
      <FaqSection release={release} />
    </I18nProvider>,
  );
  const t = (key: LandingKey) => catalogs[language][key];
  return { section: screen.getByRole("region", { name: t("download.title") }), t };
}

describe.each<Language>(["en", "ru", "tg"])("Download section (%s)", (language) => {
  it("unavailable: honest status, no button, no download link anywhere", () => {
    const { section, t } = renderDownload({ status: "unavailable" }, language);
    expect(within(section).getByTestId("android-status")).toHaveTextContent(t("download.status"));
    expect(within(section).getByText(t("download.statusText"))).toBeInTheDocument();
    expect(within(section).queryByTestId("android-download")).toBeNull();
    expect(within(section).queryAllByRole("link")).toHaveLength(0);
    expect(document.querySelector('a[href$=".apk"], a[href*="play.google"], a[download]')).toBeNull();
    expect(within(section).getByText(t("download.stepsTitle"))).toBeInTheDocument();
    expect(within(section).getByText(t("signin.noApp"))).toBeInTheDocument();
    expect(screen.getByText(t("faq.a9"))).toBeInTheDocument();
  });

  it("apk: one keyboard-reachable download link to the official file", () => {
    const { section, t } = renderDownload({ status: "apk", url: APK_URL, version: "1.0.0" }, language);
    const link = within(section).getByRole("link", { name: t("download.action") });
    expect(link).toHaveAttribute("href", APK_URL);
    expect(link).toHaveAttribute("download");
    expect(link).toHaveAttribute("type", "application/vnd.android.package-archive");
    expect(link).not.toHaveAttribute("target");
    expect(link.tabIndex).toBe(0);
    expect(within(section).getAllByRole("link")).toHaveLength(1);
    expect(within(section).queryByTestId("android-status")).toBeNull();
    expect(within(section).getByTestId("android-note")).toHaveTextContent(t("download.apk.note"));
    expect(within(section).getByTestId("android-version")).toHaveTextContent(
      t("download.version").replace("{version}", "1.0.0"),
    );
    for (const key of ["download.apk.stepsTitle", "download.apk.step1", "download.apk.step2"] as const) {
      expect(within(section).getByText(t(key))).toBeInTheDocument();
    }
    expect(within(section).getByText(t("signin.noApp.ready"))).toBeInTheDocument();
    expect(screen.getByText(t("faq.a9.ready"))).toBeInTheDocument();
  });

  it("play: opens the official listing in a new tab, safely and announced", () => {
    const { section, t } = renderDownload({ status: "play", url: PLAY_URL, version: null }, language);
    const link = within(section).getByRole("link", { name: new RegExp(t("download.play.action")) });
    expect(link.textContent.replace(/\s+/g, " ").trim()).toBe(`${t("download.play.action")} ${t("download.newTab")}`);
    expect(link).toHaveAttribute("href", PLAY_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).not.toHaveAttribute("download");
    expect(within(section).queryByTestId("android-version")).toBeNull();
    expect(within(section).getByTestId("android-note")).toHaveTextContent(t("download.play.note"));
    expect(within(section).getByText(t("download.play.step2"))).toBeInTheDocument();
    expect(screen.getByText(t("faq.a9.ready"))).toBeInTheDocument();
  });
});
