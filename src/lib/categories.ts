/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/categories.ts
 * Description: Defines the three viewpoint category groups with their labels, plus the flat category list and helpers to validate and look up category values.
 * Inputs: categoriesForValues takes an array of category value strings; isCategoryValue takes any unknown value.
 * Outputs: Exports the group data, derived TypeScript types, allCategories, isCategoryValue (boolean) and categoriesForValues (matching category objects in catalog order).
 * Author: Lily Tran
 * Collaborators: Heidi Schieb, Aiman Boullaouz
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-07
 */

// Block: the filter catalog, three groups that each hold a value, a label and a list of categories
export const categoryGroups = [
  // Water bodies group, the first filter section, covering standing and flowing water
  {
    value: "water-bodies",
    label: "Water bodies",
    categories: [
      // Each entry's value is what gets stored in the database; the label is what users see
      { value: "river", label: "River" },
      { value: "lake", label: "Lake" },
      { value: "waterfall", label: "Waterfall" },
      { value: "wetland", label: "Wetland" },
      { value: "pond", label: "Pond" },
    ],
  },
  // Terrain group: landforms and vegetation such as mountains, forests and canyons
  {
    value: "terrain",
    label: "Terrain",
    categories: [
      // Mountain entry, one of the terrain values that users can filter by
      { value: "mountain", label: "Mountain" },
      { value: "hill", label: "Hill" },
      { value: "forest", label: "Forest" },
      { value: "prairie", label: "Prairie" },
      { value: "cliff", label: "Cliff" },
      { value: "canyon", label: "Canyon" },
      { value: "valley", label: "Valley" },
      { value: "overlook", label: "Overlook" },
    ],
  },
  // Lighting and astronomy group: sun, moon, night sky and city light viewing
  {
    value: "lighting-astronomy",
    label: "Lighting & astronomy",
    categories: [
      // Sunrise and dawn share one value, so both labels map to the same filter
      { value: "sunrise", label: "Sunrise & dawn" },
      { value: "sunset", label: "Sunset" },
      { value: "golden-hour", label: "Golden hour" },
      { value: "moonrise", label: "Moonrise & moonset" },
      { value: "dark-sky", label: "Dark-sky viewing" },
      { value: "stargazing", label: "Stargazing" },
      { value: "seasonal-events", label: "Seasonal astronomy" },
      { value: "city-lights", label: "City lights" },
    ],
  },
// as const freezes the data so the literal union types below can be derived from it
] as const;

// Union of the three group values, derived from the data so the list cannot drift
export type CategoryGroup = (typeof categoryGroups)[number]["value"];
// Union of every individual category value across all groups
export type CategoryValue = (typeof categoryGroups)[number]["categories"][number]["value"];
// Category value plus its label and parent group, used by the UI for selections
export type CategorySelection = { value: CategoryValue; label: string; group: CategoryGroup };

// Block: flat list of every category with its group attached, built once at module load
export const allCategories: CategorySelection[] = categoryGroups.flatMap((group) =>
  // Copies each category and adds the group value it belongs to
  group.categories.map((category) => ({ ...category, group: group.value })),
);

// Block: type guard that tells whether an unknown value is a real category
export function isCategoryValue(value: unknown): value is CategoryValue {
  // Accepts only strings that match a category value, so bad input is rejected
  return typeof value === "string" && allCategories.some((category) => category.value === value);
}

// Block: looks up the category objects for a list of stored values
export function categoriesForValues(values: readonly string[]) {
  // Keeps catalog order rather than input order and silently drops unknown values
  return allCategories.filter((category) => values.includes(category.value));
}
