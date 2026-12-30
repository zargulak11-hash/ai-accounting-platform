import { describe, expect, it } from "vitest";

import { amountProblem, canonicalAmount, formatMoney, normalizeAmountInput, sameAmount } from "./money";

const NBSP = String.fromCharCode(0x00a0);
const NNBSP = String.fromCharCode(0x202f);

describe("money as decimal strings", () => {
  it("normalizes input: trims and turns a comma into a dot (never a number)", () => {
    expect(normalizeAmountInput(" 12,50 ")).toBe("12.50");
    expect(normalizeAmountInput("7")).toBe("7");
    expect(typeof normalizeAmountInput("7.5")).toBe("string");
  });

  it("validates like the backend: ≥ 0, ≤ 15 integer digits, limited decimals", () => {
    expect(amountProblem("0", 2)).toBeNull();
    expect(amountProblem("7.50", 2)).toBeNull();
    expect(amountProblem("0.1255", 4)).toBeNull();
    expect(amountProblem("7.555", 2)).toBe("decimals");
    expect(amountProblem("0.12345", 4)).toBe("decimals");
    for (const bad of ["-1", "+1", "1e3", ".5", "7.", "abc", "", "1 000"]) expect(amountProblem(bad, 2)).toBe("format");
    expect(amountProblem("999999999999999", 2)).toBeNull();
    expect(amountProblem("1000000000000000", 2)).toBe("tooLarge");
  });

  it("keeps precision that floats would lose", () => {
    // Number("12345678901234.56") cannot be represented exactly; the string is never converted.
    expect(canonicalAmount("12345678901234.56")).toBe("12345678901234.56");
    expect(formatMoney("12345678901234.56", "TJS")).toBe(`12${NNBSP}345${NNBSP}678${NNBSP}901${NNBSP}234.56${NBSP}TJS`);
  });

  it("compares amounts without floats", () => {
    expect(sameAmount("7", "7.00")).toBe(true);
    expect(sameAmount("007.50", "7.5")).toBe(true);
    expect(sameAmount("0.10", "0.1000")).toBe(true);
    expect(sameAmount("7.01", "7.1")).toBe(false);
  });

  it("formats API amounts with the currency, keeping the API's decimals", () => {
    expect(formatMoney("7.00", "TJS")).toBe(`7.00${NBSP}TJS`);
    expect(formatMoney("0.125", "TJS")).toBe(`0.125${NBSP}TJS`);
    expect(formatMoney("1250000.50", "USD")).toBe(`1${NNBSP}250${NNBSP}000.50${NBSP}USD`);
  });
});
