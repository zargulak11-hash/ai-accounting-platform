import { describe, expect, it } from "vitest";

import { me } from "@/test/fixtures";

import { profileChanges } from "./profile-changes";

describe("profileChanges (PATCH /me body)", () => {
  const user = me({ full_name: "Rustam Karimov", email: "rustam@example.tj", preferred_language: "tg" });

  it("is empty when nothing changed (email compared case-insensitively, as the backend lower-cases)", () => {
    expect(
      profileChanges(user, { full_name: "Rustam Karimov", email: "Rustam@Example.TJ", preferred_language: "tg" }),
    ).toEqual({});
  });

  it("sends only changed fields and clears email with null", () => {
    expect(profileChanges(user, { full_name: "Rustam K.", email: "", preferred_language: "ru" })).toEqual({
      full_name: "Rustam K.",
      email: null,
      preferred_language: "ru",
    });
  });

  it("does not send email when it was and stays empty", () => {
    expect(profileChanges(me({ email: null }), { full_name: "Rustam Karimov", email: "", preferred_language: "tg" })).toEqual(
      {},
    );
  });
});
