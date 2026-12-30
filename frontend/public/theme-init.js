/*
 * FINLEDIQ — applies the appearance last shown on this device before the app renders, so the page never flashes
 * the default theme. (After sign-in the app switches to the signed-in user's own saved appearance.)
 * Loaded as an external file because the production Content-Security-Policy forbids inline scripts.
 * Keep the key, ids and colours in sync with src/lib/theme/theme.ts. Default (nothing saved): Violet.
 */
(function () {
  // Theme switch hidden (src/lib/theme/theme.ts THEME_SWITCHER_ENABLED): always Violet, ignoring saved choices.
  var switcherEnabled = false;
  var meta = {
    violet: { color: "#0a0822", scheme: "dark" },
    emerald: { color: "#07160f", scheme: "dark" },
    champagne: { color: "#efe4d2", scheme: "light" },
    "emerald-champagne": { color: "#f3ede1", scheme: "light" },
    notebook: { color: "#f8faff", scheme: "light" },
  };
  var theme = "violet";
  if (switcherEnabled) {
    try {
      var saved = window.localStorage.getItem("finlediq.theme");
      if (saved && Object.prototype.hasOwnProperty.call(meta, saved)) theme = saved;
    } catch (error) {
      // Storage blocked: keep the default.
    }
  }
  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = meta[theme].scheme;
  // "/" is the public website: paint the first frame in its own colours, not the saved app theme — the brand
  // intro's midnight navy when the intro is about to play (first visit in this tab, motion allowed; keep in sync with
  // src/features/landing/BrandIntro.tsx), otherwise lavender. data-theme stays untouched; the website resets or
  // removes this marker itself.
  if (window.location.pathname === "/") {
    var introSeen = false;
    try {
      introSeen = window.sessionStorage.getItem("finlediq.introSeen") === "1";
    } catch (error) {
      // Storage blocked: assume the intro will play.
    }
    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.setAttribute("data-public-home", introSeen || reduceMotion ? "" : "intro");
  }
  var color = document.querySelector('meta[name="theme-color"]');
  if (color) color.setAttribute("content", meta[theme].color);
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.setAttribute("content", meta[theme].scheme);
})();
