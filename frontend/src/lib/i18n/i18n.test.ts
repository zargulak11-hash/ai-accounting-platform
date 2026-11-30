import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/errors";

import { errorMessage } from "./error-message";
import { en } from "./messages/en";
import { ru } from "./messages/ru";
import { tg } from "./messages/tg";
import { createTranslator, isMessageKey, missingKeys } from "./translate";

describe("translator", () => {
  it("falls back to English for untranslated keys", () => {
    for (const language of ["tg", "ru"] as const) {
      const t = createTranslator(language);
      for (const key of missingKeys(language)) expect(t(key)).toBe(en[key]);
    }
  });

  it("uses the translation when one exists", () => {
    expect(createTranslator("tg")("nav.staff")).toBe(tg["nav.staff"]);
    expect(createTranslator("ru")("nav.staff")).toBe(ru["nav.staff"]);
  });

  it("tg and ru keep exactly the English {placeholders}", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const catalog of [tg, ru]) {
      for (const [key, text] of Object.entries(catalog)) {
        if (isMessageKey(key)) expect(placeholders(text), key).toEqual(placeholders(en[key]));
      }
    }
  });

  it("interpolates {placeholders} and leaves unknown ones untouched", () => {
    const t = createTranslator("en");
    expect(t("common.requestId", { id: "abc" })).toBe("Request ID: abc");
    expect(t("common.requestId")).toBe("Request ID: {id}");
  });

  it("tg and ru only contain keys that exist in English", () => {
    for (const catalog of [tg, ru]) {
      for (const key of Object.keys(catalog)) expect(isMessageKey(key)).toBe(true);
    }
  });
});

describe("errorMessage", () => {
  const t = createTranslator("en");

  it("uses the translation for a known backend code", () => {
    const error = new ApiError({ status: 409, code: "VERSION_CONFLICT", message: "backend text" });
    expect(errorMessage(error, t)).toBe(en["errors.VERSION_CONFLICT"]);
  });

  it("uses the backend message for an unknown code", () => {
    const error = new ApiError({ status: 400, code: "SOMETHING_NEW", message: "backend text" });
    expect(errorMessage(error, t)).toBe("backend text");
  });

  it("computes lockout minutes from Retry-After, else keeps the backend text", () => {
    const withHeader = new ApiError({
      status: 429,
      code: "ACCOUNT_TEMPORARILY_LOCKED",
      message: "backend text",
      retryAfterSeconds: 61,
    });
    expect(errorMessage(withHeader, t)).toBe("Too many failed sign-in attempts. Try again in 2 minute(s).");
    const withoutHeader = new ApiError({ status: 429, code: "ACCOUNT_TEMPORARILY_LOCKED", message: "backend text" });
    expect(errorMessage(withoutHeader, t)).toBe("backend text");
  });
});
