import { describe, expect, it } from "vitest";
import { findDuplicateViewpoint, isSameViewpointName } from "./duplicate-viewpoint";

describe("isSameViewpointName", () => {
  it.each([
    ["Baker Wetland", "Baker Wetlands"],
    ["Baker Wetlands", "  the baker wet-lands "],
    ["Baker Wetlands", "Baker Wetlnads"],
    ["Potter's Lake", "Potters Lake"],
  ])("matches %s with %s", (a, b) => {
    expect(isSameViewpointName(a, b)).toBe(true);
  });

  it.each([
    ["Baker Wetlands", "Potter Lake"],
    ["East Overlook", "West Overlook"],
    ["Lookout 1", "Lookout 2"],
    ["Hill", "Mill"],
  ])("keeps %s and %s apart", (a, b) => {
    expect(isSameViewpointName(a, b)).toBe(false);
  });
});

describe("findDuplicateViewpoint", () => {
  const upload = { name: "Baker Wetland", latitude: 38.92, longitude: -95.22 };
  // 0.001 degrees of latitude is about 111 meters.
  const saved = (degrees: number, id: string, name = "Baker Wetlands") => ({
    id,
    name,
    latitude: upload.latitude + degrees,
    longitude: upload.longitude,
  });

  it("returns the closest match within 500 meters", () => {
    expect(findDuplicateViewpoint([saved(0.004, "far"), saved(0.001, "near")], upload)?.id).toBe("near");
  });

  it("needs both a matching name and a nearby location", () => {
    expect(findDuplicateViewpoint([saved(0.006, "670m")], upload)).toBeNull();
    expect(findDuplicateViewpoint([saved(0, "other", "Potter Lake")], upload)).toBeNull();
  });
});