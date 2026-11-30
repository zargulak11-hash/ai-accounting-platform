import "@testing-library/jest-dom/vitest";

import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";

import { tokenStore } from "@/lib/api";
import { resetSessionEndReason } from "@/lib/auth/session";

import { server } from "./msw-server";

// Pages are lazy-loaded route chunks; the first visit in a test file compiles the module, which can take
// longer than the 1 s default under a parallel full run. Waiting longer changes no assertion.
configure({ asyncUtilTimeout: 5000 });

// jsdom does not implement <dialog> modality; all supported browsers do. Minimal stand-in for tests only.
if (typeof HTMLDialogElement.prototype.showModal !== "function") {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}

beforeAll(() => {
  // Any request without a matching handler fails the test: no accidental real network calls.
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  tokenStore.clear();
  resetSessionEndReason();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterAll(() => {
  server.close();
});
