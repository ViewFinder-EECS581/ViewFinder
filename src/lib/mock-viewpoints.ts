import { categoryGroups } from "./categories";

export const lightingAstronomyCategories = categoryGroups[2].categories;

export type LightingAstronomyCategory =
  (typeof lightingAstronomyCategories)[number]["value"];

export type Viewpoint = {
  id: string;
  name: string;
  area: string;
  latitude: number;
  longitude: number;
  note: string;
  image: string;
  lightingAstronomy?: LightingAstronomyCategory[];
  categories?: string[];
  creator?: string;
  capturedAt?: string;
  tags?: string[];
};

const sampleViewpoints: Viewpoint[] = [
  {
    id: "massachusetts-street",
    name: "Massachusetts Street",
    area: "Downtown · Lawrence",
    latitude: 38.9497772,
    longitude: -95.2359095,
    note: "A slow stroll past the heart of downtown.",
    image:
      "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=720&q=85",
    lightingAstronomy: ["city-lights"],
    tags: ["city lights"],
  },
  {
    id: "burcham-park",
    name: "Burcham Park",
    area: "Kansas River · Lawrence",
    latitude: 38.9799457,
    longitude: -95.2413074,
    note: "A riverside pause beneath the open Kansas sky.",
    image:
      "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=720&q=85",
    categories: ["river"],
    lightingAstronomy: ["sunrise", "sunset", "moonrise", "seasonal-events"],
    tags: ["water"],
  },
  {
    id: "potter-lake",
    name: "Potter Lake",
    area: "KU Campus · Lawrence",
    latitude: 38.9603032,
    longitude: -95.2486305,
    note: "A calm pocket of water on the hilltop campus.",
    image:
      "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=720&q=85",
    categories: ["lake"],
    lightingAstronomy: ["sunrise", "sunset", "moonrise"],
    tags: ["water"],
  },
  {
    id: "prairie-park",
    name: "Prairie Park Nature Center",
    area: "Prairie Park · Lawrence",
    latitude: 38.9330757,
    longitude: -95.2155032,
    note: "A quiet trail through prairie and woodland.",
    image:
      "https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=720&q=85",
    categories: ["forest", "prairie"],
    lightingAstronomy: ["sunrise", "sunset", "dark-sky", "seasonal-events"],
    tags: ["forest"],
  },
  {
    id: "clinton-state-park",
    name: "Clinton State Park",
    area: "Clinton Lake · Douglas County",
    latitude: 38.9381278,
    longitude: -95.3687087,
    note: "Big-sky shoreline a short drive west of town.",
    image:
      "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=720&q=85",
    categories: ["lake"],
    lightingAstronomy: [
      "sunrise",
      "sunset",
      "moonrise",
      "dark-sky",
      "seasonal-events",
    ],
    tags: ["water"],
  },
];

// Filters and the detail page read `categories`, as saved viewpoints do.
export const mockViewpoints: Viewpoint[] = sampleViewpoints.map((viewpoint) => ({
  ...viewpoint,
  categories: [
    ...(viewpoint.categories ?? []),
    ...(viewpoint.lightingAstronomy ?? []),
  ],
}));