import type { Viewpoint } from "@/lib/mock-viewpoints";

export function buildViewpointGeoJson(
  viewpoints: Viewpoint[],
  selectedId?: string,
) {
  return {
    type: "FeatureCollection" as const,
    features: viewpoints.map((viewpoint, index) => ({
      type: "Feature" as const,
      id: index,
      properties: {
        viewpointId: viewpoint.id,
        index,
        selected: viewpoint.id === selectedId,
      },
      geometry: {
        type: "Point" as const,
        coordinates: [viewpoint.longitude, viewpoint.latitude],
      },
    })),
  };
}
