/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/clustering.ts
 * Description: Converts viewpoints into a GeoJSON FeatureCollection that the map's clustered point source draws as markers.
 * Inputs: A list of viewpoints and an optional id of the currently selected viewpoint.
 * Outputs: Returns a plain GeoJSON object with one point feature per viewpoint and a selected flag.
 * Author: Zain Cheema
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-08
 */

import type { Viewpoint } from "@/lib/mock-viewpoints";

// Block: converts viewpoints into a GeoJSON collection for the map's clustered point source.
export function buildViewpointGeoJson(
  // Input list of viewpoints to plot as points.
  viewpoints: Viewpoint[],
  // Optional id of the viewpoint that is open, used to flag its marker.
  selectedId?: string,
) {
  // Block: returns a GeoJSON FeatureCollection object ready to hand to a MapLibre source.
  return {
    // Marks the top level as a FeatureCollection, the GeoJSON container type.
    type: "FeatureCollection" as const,
    // Maps each viewpoint to one GeoJSON feature; the list order is kept.
    features: viewpoints.map((viewpoint, index) => ({
      // Each viewpoint becomes a single GeoJSON Feature.
      type: "Feature" as const,
      // Numeric id is the array index, which MapLibre needs for feature state.
      id: index,
      properties: {
        // Original viewpoint id kept so a clicked marker can be traced back to its record.
        viewpointId: viewpoint.id,
        // Array position stored as a property so the map can look the viewpoint up by index.
        index,
        // True when this viewpoint is the open one, so the map can style its marker differently.
        selected: viewpoint.id === selectedId,
      },
      geometry: {
        // Each viewpoint is a single point geometry.
        type: "Point" as const,
        // GeoJSON coordinates are longitude first, then latitude.
        coordinates: [viewpoint.longitude, viewpoint.latitude],
      },
    })),
  };
}
