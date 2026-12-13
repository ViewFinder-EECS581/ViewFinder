import { describe, expect, it } from "vitest";
import { isProfileId, validateProfile } from "./profile-model";

describe("public profile model", () => {
  it("accepts only user ids as profile slugs", () => {
    expect(isProfileId("8f2b6c1e-3a4d-4b5c-9d6e-7f8a9b0c1d2e")).toBe(true);
    expect(isProfileId("alex-rivera")).toBe(false);
    expect(isProfileId("")).toBe(false);
  });

  it("validates profile edits", () => {
    expect(validateProfile({ display_name: "Alex", avatar_url: "", bio: "" })).toEqual({});
    expect(
      validateProfile({
        display_name: "",
        avatar_url: "http://example.test/a.png",
        bio: "x".repeat(501),
      }),
    ).toEqual({
      display_name: expect.any(String),
      avatar_url: expect.any(String),
      bio: expect.any(String),
    });
    expect(
      validateProfile({ display_name: "x".repeat(101), avatar_url: "https://example.test/a.png", bio: "" }),
    ).toEqual({ display_name: expect.any(String) });
  });
});
