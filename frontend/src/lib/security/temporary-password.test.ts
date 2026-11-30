import { describe, expect, it, vi } from "vitest";

import { passwordProblem } from "@/lib/validation/password";

import { generateTemporaryPassword, PASSWORD_ALPHABET } from "./temporary-password";

const FORMAT = new RegExp(`^[${PASSWORD_ALPHABET}]{4}-[${PASSWORD_ALPHABET}]{4}-[${PASSWORD_ALPHABET}]{4}$`);

describe("generateTemporaryPassword", () => {
  it("produces the grouped format, passes the backend policy and mixes letters and digits", () => {
    for (let i = 0; i < 200; i++) {
      const value = generateTemporaryPassword("+992901234567");
      expect(value).toMatch(FORMAT);
      expect(passwordProblem(value, "+992901234567")).toBeNull();
      expect(value).toMatch(/[A-Za-z]/);
      expect(value).toMatch(/[0-9]/);
    }
  });

  it("uses crypto.getRandomValues and never Math.random", () => {
    const cryptoSpy = vi.spyOn(crypto, "getRandomValues");
    const mathSpy = vi.spyOn(Math, "random");
    generateTemporaryPassword();
    expect(cryptoSpy).toHaveBeenCalled();
    expect(mathSpy).not.toHaveBeenCalled();
  });

  it("does not repeat (1 000 samples are all distinct)", () => {
    const values = new Set(Array.from({ length: 1000 }, () => generateTemporaryPassword()));
    expect(values.size).toBe(1000);
  });

  it("rejects biased bytes (rejection sampling: bytes ≥ 224 are skipped for a 56-letter alphabet)", () => {
    // 255 and 230 must be skipped; then 0..11 select A,B,C,D,E,F,G,H,J,K,L,M; a digit comes from index 48+.
    const bytes = [255, 230, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 48];
    let call = 0;
    const fake = (buffer: Uint8Array) => {
      buffer[0] = bytes[call % bytes.length] ?? 0;
      call += 1;
      return buffer;
    };
    const value = generateTemporaryPassword(null, fake);
    expect(value.startsWith("ABCD-EFGH-JKL2")).toBe(true);
  });

  it("covers the whole alphabet (no character is unreachable)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) for (const ch of generateTemporaryPassword().replaceAll("-", "")) seen.add(ch);
    expect(seen.size).toBe(PASSWORD_ALPHABET.length);
  });
});
