// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import type { CategoryValue } from "../../lib/categories";

/**
 * Keeps the viewpoints that have every selected category (AND), across and
 * within category groups. With nothing selected, every viewpoint is kept.
 */
export function filterViewpointsByCategories<
  T extends { categories?: readonly string[] },
>(viewpoints: T[], selectedCategories: readonly CategoryValue[]): T[] {
  if (selectedCategories.length === 0) return viewpoints;

  return viewpoints.filter((viewpoint) =>
    selectedCategories.every((category) =>
      viewpoint.categories?.includes(category),
    ),
  );
}