/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/viewpoint-feature.ts
 * Description: Picks the marker feature for a viewpoint from its tags, using water, forest or city lights when present and a plain pin otherwise.
 * Inputs: An optional list of tag strings for a viewpoint.
 * Outputs: Returns one of water, forest, city lights or pin.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-03
 */

// Block: the marker feature kinds the map knows how to draw.
export type ViewpointFeature = "water" | "forest" | "city lights" | "pin";

// Block: picks the first recognised feature tag for a viewpoint, defaulting to a plain pin.
export function getViewpointFeature(
  // Tag list from the viewpoint, which may be missing.
  tags: readonly string[] | undefined,
): ViewpointFeature {
  // Walks the tags in order, so the first recognised one wins.
  for (const tag of tags ?? []) {
    // Trims and lower-cases the tag so matching ignores case and stray spaces.
    const feature = tag.trim().toLowerCase();
    // Only three tags map to their own feature; any other tag falls through to the default.
    switch (feature) {
      // Matching tags return themselves as the feature name, so no lookup table is needed.
      case "water":
      case "forest":
      case "city lights":
        // Returns the matched feature name.
        return feature;
    }
  }
  // No recognised tag was found, so the default pin marker is used.
  return "pin";
}
