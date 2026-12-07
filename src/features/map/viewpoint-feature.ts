export type ViewpointFeature = "water" | "forest" | "city lights" | "pin";

export function getViewpointFeature(
  tags: readonly string[] | undefined,
): ViewpointFeature {
  for (const tag of tags ?? []) {
    const feature = tag.trim().toLowerCase();
    switch (feature) {
      case "water":
      case "forest":
      case "city lights":
        return feature;
    }
  }
  return "pin";
}
