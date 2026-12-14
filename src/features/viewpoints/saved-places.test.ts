import { describe, expect, it } from "vitest";
import {
  filterPlaceIdsByMembership,
  normalizeCollectionTitle,
} from "./saved-places";

describe("saved place collections", () => {
  it("trims collection titles and rejects blank or oversized names", () => {
    expect(normalizeCollectionTitle("  Weekend trips  ")).toEqual({
      valid: true,
      title: "Weekend trips",
    });
    expect(normalizeCollectionTitle("   ")).toMatchObject({ valid: false });
    expect(normalizeCollectionTitle("x".repeat(41))).toMatchObject({
      valid: false,
    });
  });

  it("preserves place order while filtering to collection memberships", () => {
    expect(
      filterPlaceIdsByMembership(
        ["first", "second", "third"],
        [{ viewpoint_id: "third" }, { viewpoint_id: "first" }],
      ),
    ).toEqual(["first", "third"]);
  });
});
