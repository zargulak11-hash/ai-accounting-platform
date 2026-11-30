/// <reference types="vitest/config" />
import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const DEFAULT_API_PROXY_TARGET = "http://127.0.0.1:8000";

/**
 * Adds a strict Content-Security-Policy to the production build only.
 * (The dev server needs inline scripts for hot reload, so it is not applied there.)
 * `frame-ancestors` cannot be set through <meta>; set it as an HTTP header when deploying.
 */
function contentSecurityPolicy(apiBaseUrl: string): Plugin {
  const connectSources = ["'self'"];
  if (/^https?:\/\//.test(apiBaseUrl)) connectSources.push(new URL(apiBaseUrl).origin);
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    `connect-src ${connectSources.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
  return {
    name: "finlediq-csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiBaseUrl = env.VITE_API_BASE_URL ?? "/api/v1";

  return {
    plugins: [react(), tailwindcss(), contentSecurityPolicy(apiBaseUrl)],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      // The backend allows CORS only for configured origins; proxying keeps the browser on one origin.
      proxy: {
        "/api": { target: env.DEV_API_PROXY_TARGET ?? DEFAULT_API_PROXY_TARGET, changeOrigin: false },
      },
    },
    build: {
      sourcemap: false,
      // Never inline fonts as data: URLs — the production CSP allows fonts from 'self' only.
      assetsInlineLimit: (filePath: string) => (/\.(woff2?|ttf|otf)$/i.test(filePath) ? false : undefined),
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
      restoreMocks: true,
      // Multi-step UI flows (lazy routes + dialogs) can exceed 5 s on a loaded machine.
      testTimeout: 15_000,
      css: false,
    },
  };
});
