/** Cases mirror backend/tests/unit/test_schemas.py and test_core.py (password policy). */
import { describe, expect, it } from "vitest";

import { newPasswordSchema, passwordProblem } from "./password";
import { loginPhoneSchema, normalizeLoginPhone } from "./phone";

describe("normalizeLoginPhone (mirrors backend normalize_login_phone)", () => {
  it.each([
    ["+992 90 123 45 67", "+992901234567"],
    ["+992-90-123-45-67", "+992901234567"],
    ["(+992) 90.123.45.67", "+992901234567"],
    ["00992901234567", "+992901234567"],
    ["+12025550123", "+12025550123"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeLoginPhone(input)).toBe(expected);
  });

  it.each(["901234567", "+0992901234567", "+992", "+99290123456789012", "+992 90 abc 45 67", ""])(
    "rejects %s",
    (input) => {
      expect(normalizeLoginPhone(input)).toBeNull();
    },
  );

  it("loginPhoneSchema returns E.164 or a message key", () => {
    expect(loginPhoneSchema.parse(" +992 90 123 45 67 ")).toBe("+992901234567");
    const result = loginPhoneSchema.safeParse("12345");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("validation.phone.format");
  });
});

describe("passwordProblem (mirrors backend password_problem)", () => {
  it.each([
    ["short1", "validation.password.tooShort"],
    ["x".repeat(129), "validation.password.tooLong"],
    [" leading-space", "validation.password.spaces"],
    ["trailing-space ", "validation.password.spaces"],
    ["aaaaaaaa", "validation.password.tooSimple"],
    ["12121212", "validation.password.tooSimple"],
  ])("%s → %s", (password, expected) => {
    expect(passwordProblem(password)).toBe(expected);
  });

  it("rejects the end of the phone number", () => {
    expect(passwordProblem("901234567", "+992901234567")).toBe("validation.password.isPhone");
    expect(passwordProblem("992901234567", "+992901234567")).toBe("validation.password.isPhone");
  });

  it("accepts a good password", () => {
    expect(passwordProblem("Dushanbe-2026", "+992901234567")).toBeNull();
    expect(newPasswordSchema.safeParse("Dushanbe-2026").success).toBe(true);
  });

  it("counts characters like Python (code points), so 8 emoji are 8 characters", () => {
    expect(passwordProblem("😀😁😂🤣😃😄😅😆")).toBeNull();
  });
});
