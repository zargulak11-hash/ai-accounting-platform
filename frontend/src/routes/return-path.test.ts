import { describe, expect, it } from "vitest";

import { safeReturnPath } from "./return-path";

describe("safeReturnPath (open-redirect protection)", () => {
  it("accepts in-app paths", () => {
    expect(safeReturnPath({ from: "/account" })).toBe("/account");
    expect(safeReturnPath({ from: "/b/123/staff?x=1" })).toBe("/b/123/staff?x=1");
  });

  it.each([
    [{ from: "//evil.example" }],
    [{ from: "/\\evil.example" }],
    [{ from: "https://evil.example" }],
    [{ from: "javascript:alert(1)" }],
    [{ from: 42 }],
    [null],
    ["/account"],
    [{}],
  ])("rejects %j", (state) => {
    expect(safeReturnPath(state)).toBeNull();
  });
});
