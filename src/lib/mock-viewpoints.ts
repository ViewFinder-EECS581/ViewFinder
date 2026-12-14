/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/mock-viewpoints.ts
 * Description: Holds the built-in sample viewpoints used for demo mode and gallery testing, with placeholder photos and category data merged in.
 * Inputs: None.
 * Outputs: Exports lightingAstronomyCategories, the Viewpoint and LightingAstronomyCategory types, and mockViewpoints, the sample list with categories filled in.
 * Author: Aiman Boullaouz
 * Collaborators: Heidi Schieb, Audrey Facer, Lily Tran, Aayush Gajakas
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-05
 */

import { categoryGroups } from "./categories";

// Block: lighting and astronomy category entries, pulled from group index 2 of the catalog
export const lightingAstronomyCategories = categoryGroups[2].categories;

// Block: union of the lighting values, used to type the lightingAstronomy field of a viewpoint
export type LightingAstronomyCategory =
  (typeof lightingAstronomyCategories)[number]["value"];

// Block: shape of one viewpoint as the UI reads it; optional fields appear only on some data
export type Viewpoint = {
  // Stable id, used in the detail page URL
  id: string;
  // Display name shown on the card and the detail page
  name: string;
  // Neighborhood or city line shown under the name
  area: string;
  // Latitude in decimal degrees, used to place the map marker
  latitude: number;
  // Longitude in decimal degrees, paired with latitude for the map marker
  longitude: number;
  // One-line note shown on the card
  note: string;
  /** Cover photo, used wherever only one is shown. */
  image: string;
  /** Every photo in display order, cover first. Omitted when there is only one. */
  // Gallery list in display order, cover first; absent when the viewpoint has a single photo
  images?: string[];
  // Lighting and astronomy categories this viewpoint suits; empty when none apply
  lightingAstronomy?: LightingAstronomyCategory[];
  // Filter categories such as water or forest types
  categories?: string[];
  // Optional credit line naming who made the photo
  creator?: string;
  // Capture date as an ISO string, when it is known
  capturedAt?: string;
  // When the viewpoint was created, as an ISO string
  createdAt?: string;
  // Average star rating from the summary data; absent until there are reviews
  averageRating?: number;
  // Number of reviews behind the average, used in the card label
  reviewCount?: number;
  // Free-form tags shown with the filter chips
  tags?: string[];
};

// Placeholder photos for testing the gallery; they are not of these places.
// Block: city-scene placeholder photo, used as a cover and gallery image in the samples
const cityPhoto =
  "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=720&q=85";
// Forest placeholder photo used across the sample gallery
const forestPhoto =
  "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=720&q=85";
// Water placeholder photo used across the sample gallery
const waterPhoto =
  "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=720&q=85";
// Wildlife placeholder photo used across the sample gallery
const wildlifePhoto =
  "https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=720&q=85";
// Lake placeholder photo used across the sample gallery
const lakePhoto =
  "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=720&q=85";

// Block: the five hand-written sample viewpoints, before category data is merged in
const sampleViewpoints: Viewpoint[] = [
  {
    // Id for the Massachusetts Street sample, which is also its detail page path
    id: "massachusetts-street",
    name: "Massachusetts Street",
    area: "Downtown · Lawrence",
    // Latitude of the downtown Lawrence sample
    latitude: 38.9497772,
    longitude: -95.2359095,
    note: "A slow stroll past the heart of downtown.",
    // Cover photo for the Massachusetts Street sample
    image: cityPhoto,
    // Gallery of three placeholder photos, cover first, reusing the shared image constants
    images: [cityPhoto, lakePhoto, forestPhoto],
    // City lights is the lighting value for this sample; it has no filter category
    lightingAstronomy: ["city-lights"],
    // Free-form tag shown with the filter chips, separate from the category values
    tags: ["city lights"],
  },
  {
    // Id for the Burcham Park sample, a riverside spot on the Kansas River
    id: "burcham-park",
    name: "Burcham Park",
    area: "Kansas River · Lawrence",
    latitude: 38.9799457,
    longitude: -95.2413074,
    note: "A riverside pause beneath the open Kansas sky.",
    // Cover photo for Burcham Park, the forest placeholder image
    image: forestPhoto,
    // Gallery of four placeholders, cover first, for the riverside sample
    images: [forestPhoto, waterPhoto, wildlifePhoto, lakePhoto],
    // River filter category, matching the water bodies group
    categories: ["river"],
    // Lighting values for sunrise, sunset, moonrise and seasonal astronomy at this spot
    lightingAstronomy: ["sunrise", "sunset", "moonrise", "seasonal-events"],
    tags: ["water"],
  },
  {
    // Id for the Potter Lake sample, a calm pocket of water on the KU campus
    id: "potter-lake",
    name: "Potter Lake",
    area: "KU Campus · Lawrence",
    latitude: 38.9603032,
    longitude: -95.2486305,
    note: "A calm pocket of water on the hilltop campus.",
    image: waterPhoto,
    // Gallery of two placeholders for the lake sample
    images: [waterPhoto, forestPhoto],
    // Lake filter category
    categories: ["lake"],
    // Lighting values for sunrise, sunset and moonrise
    lightingAstronomy: ["sunrise", "sunset", "moonrise"],
    tags: ["water"],
  },
  {
    // Id for the Prairie Park sample, a trail through prairie and woodland
    id: "prairie-park",
    name: "Prairie Park Nature Center",
    area: "Prairie Park · Lawrence",
    latitude: 38.9330757,
    longitude: -95.2155032,
    note: "A quiet trail through prairie and woodland.",
    image: wildlifePhoto,
    // Forest and prairie filter categories for this trail
    categories: ["forest", "prairie"],
    // Lighting values, including dark-sky, which suits this quiet spot
    lightingAstronomy: ["sunrise", "sunset", "dark-sky", "seasonal-events"],
    tags: ["forest"],
  },
  {
    // Id for the Clinton State Park sample, a shoreline on Clinton Lake
    id: "clinton-state-park",
    name: "Clinton State Park",
    area: "Clinton Lake · Douglas County",
    latitude: 38.9381278,
    longitude: -95.3687087,
    note: "Big-sky shoreline a short drive west of town.",
    image: lakePhoto,
    // Gallery of five placeholders, cover first, the largest set of any sample
    images: [lakePhoto, waterPhoto, wildlifePhoto, forestPhoto, cityPhoto],
    // Lake filter category for the reservoir shoreline
    categories: ["lake"],
    // Lighting values, the longest list, covering dark-sky viewing and seasonal astronomy
    lightingAstronomy: [
      "sunrise",
      "sunset",
      "moonrise",
      "dark-sky",
      "seasonal-events",
    ],
    // Free-form water tag for the lake sample
    tags: ["water"],
  },
];

// Filters and the detail page read `categories`, as saved viewpoints do.
// Block: exported sample list with category data merged in so filters read one field
export const mockViewpoints: Viewpoint[] = sampleViewpoints.map((viewpoint) => ({
  // Keeps every original field and adds the merged categories field
  ...viewpoint,
  // Starts the merged categories with the explicit ones, then the lighting ones
  categories: [
    // Explicit filter categories, such as water bodies or terrain types
    ...(viewpoint.categories ?? []),
    // Lighting and astronomy values are appended so filters see them as categories too
    ...(viewpoint.lightingAstronomy ?? []),
  ],
// Ends the map over the samples; it returns a new array and leaves the source list unchanged
}));