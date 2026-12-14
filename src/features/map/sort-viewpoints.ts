/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/sort-viewpoints.ts
 * Description: Returns a sorted copy of a viewpoint list by newest, rating or distance, with missing values placed last.
 * Inputs: A list of viewpoints, each optionally with distanceMiles, and the chosen sort key.
 * Outputs: Returns a new sorted array; the input array is not changed.
 * Author: Aayush Gajakas
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-08
 */

import type { Viewpoint } from "../../lib/mock-viewpoints";

// Block: the three sort orders the list can use: newest, rating and distance.
export type ViewpointSort = "newest" | "rating" | "distance";
// Block: viewpoint shape with an optional distance, which is only present when sorting by distance.
type SortableViewpoint = Viewpoint & { distanceMiles?: number };

// Block: returns a sorted copy of the viewpoints, leaving the input array unchanged.
export function sortViewpoints<T extends SortableViewpoint>(
  // Input list and the chosen sort key.
  viewpoints: readonly T[], sort: ViewpointSort,
): T[] {
  // Block: turns an ISO date string into milliseconds, with missing or bad dates treated as oldest.
  const timestamp = (value?: string) => {
    // An empty value becomes NaN, which is rejected in the next step.
    const parsed = value ? Date.parse(value) : NaN;
    // Non-finite results become minus infinity so missing or bad dates sort last in newest-first order.
    return Number.isFinite(parsed) ? parsed : -Infinity;
  };
  // Block: the rating used for sorting; viewpoints without reviews count as the lowest rating.
  const rating = (view: T) => view.reviewCount && Number.isFinite(view.averageRating)
    // Reads the average only after the finite check, so the non-null assertion is safe.
    ? view.averageRating! : -Infinity;
  // Copies the array before sorting so the caller's list is not reordered in place.
  return [...viewpoints].sort((a, b) => {
    // Nearest first; viewpoints without a distance go to the end.
    if (sort === "distance") return (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity);
    // Highest rating first; ties go to the viewpoint with more reviews.
    if (sort === "rating") return rating(b) - rating(a) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    // Default is newest first by creation time.
    return timestamp(b.createdAt) - timestamp(a.createdAt);
  });
}
