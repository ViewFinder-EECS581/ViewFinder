export const categoryGroups = [
  {
    value: "water-bodies",
    label: "Water bodies",
    categories: [
      { value: "river", label: "River" },
      { value: "lake", label: "Lake" },
      { value: "ocean", label: "Ocean or sea" },
      { value: "waterfall", label: "Waterfall" },
      { value: "wetland", label: "Wetland" },
    ],
  },
  {
    value: "terrain",
    label: "Terrain",
    categories: [
      { value: "mountain", label: "Mountain" },
      { value: "hill", label: "Hill" },
      { value: "forest", label: "Forest" },
      { value: "prairie", label: "Prairie" },
      { value: "cliff", label: "Cliff or overlook" },
      { value: "canyon", label: "Canyon" },
    ],
  },
  {
    value: "lighting-astronomy",
    label: "Lighting & astronomy",
    categories: [
      { value: "sunrise", label: "Sunrise & dawn" },
      { value: "sunset", label: "Sunset & golden hour" },
      { value: "moonrise", label: "Moonrise & moonset" },
      { value: "dark-sky", label: "Dark-sky viewing" },
      { value: "seasonal-events", label: "Seasonal astronomy" },
      { value: "city-lights", label: "City lights" },
    ],
  },
] as const;

export type CategoryGroup = (typeof categoryGroups)[number]["value"];
export type CategoryValue = (typeof categoryGroups)[number]["categories"][number]["value"];
export type CategorySelection = { value: CategoryValue; label: string; group: CategoryGroup };

export const allCategories: CategorySelection[] = categoryGroups.flatMap((group) =>
  group.categories.map((category) => ({ ...category, group: group.value })),
);

export function isCategoryValue(value: unknown): value is CategoryValue {
  return typeof value === "string" && allCategories.some((category) => category.value === value);
}

export function categoriesForValues(values: readonly string[]) {
  return allCategories.filter((category) => values.includes(category.value));
}
