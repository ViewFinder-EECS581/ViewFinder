/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/category-filter.tsx
 * Description: Filters viewpoints so only those carrying every selected category are kept.
 * Inputs: A list of viewpoints with optional categories arrays, and the selected category values.
 * Outputs: Returns the filtered list, or the original list when no category is selected.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-08
 */

// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import type { CategoryValue } from "../../lib/categories";

/**
 * Keeps the viewpoints that have every selected category (AND), across and
 * within category groups. With nothing selected, every viewpoint is kept.
 */
// Block: keeps the viewpoints that have every selected category, an AND filter across all groups.
export function filterViewpointsByCategories<
  T extends { categories?: readonly string[] },
// Takes any list of items with an optional categories array and the chosen category values.
>(viewpoints: T[], selectedCategories: readonly CategoryValue[]): T[] {
  // With no categories selected, the original list is returned unchanged.
  if (selectedCategories.length === 0) return viewpoints;

  // Keeps a viewpoint only if every selected category is present in its categories array.
  return viewpoints.filter((viewpoint) =>
    // Each selected category must match, so every added category narrows the results further.
    selectedCategories.every((category) =>
      // A missing categories array gives undefined, which fails the match and drops the viewpoint.
      viewpoint.categories?.includes(category),
    ),
  );
}