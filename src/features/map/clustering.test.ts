import { describe, expect, it } from "vitest";
import type { Viewpoint } from "@/lib/mock-viewpoints";
import { buildViewpointGeoJson } from "./clustering";

function makeViewpoints(count: number): Viewpoint[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `viewpoint-${index}`,
    name: `Viewpoint ${index}`,
    area: "Test area",
    latitude: 38 + (index % 100) / 1000,
    longitude: -95 + (index % 100) / 1000,
    note: "",
    image: "",
  }));
}

describe("buildViewpointGeoJson", () => {
  it("creates one point feature per viewpoint for native clustering", () => {
    const viewpoints = makeViewpoints(5_000);
    const geoJson = buildViewpointGeoJson(viewpoints);

    expect(geoJson.features).toHaveLength(5_000);
    expect(geoJson.features[0]).toMatchObject({
      properties: { viewpointId: "viewpoint-0", index: 0, selected: false },
      geometry: { type: "Point", coordinates: [-95, 38] },
    });
  });

  it("marks only the active viewpoint as selected", () => {
    const viewpoints = makeViewpoints(3);
    const geoJson = buildViewpointGeoJson(viewpoints, "viewpoint-1");

    expect(
      geoJson.features.map((feature) => feature.properties.selected),
    ).toEqual([false, true, false]);
  });
});
