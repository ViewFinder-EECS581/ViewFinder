import { describe, expect, it } from "vitest";
import { getViewpointFeature } from "./viewpoint-feature";

describe("getViewpointFeature", () => {
  it.each(["water", "forest", "city lights"] as const)(
    "uses the %s feature tag",
    (tag) => {
      expect(getViewpointFeature([tag])).toBe(tag);
    },
  );

  it("matches tags without regard to case or surrounding whitespace", () => {
    expect(getViewpointFeature(["  WATER "])).toBe("water");
  });

  it("uses the pin for missing or unrecognized tags", () => {
    expect(getViewpointFeature(undefined)).toBe("pin");
    expect(getViewpointFeature(["quiet", "scenic"])).toBe("pin");
  });
});
