/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/lighting-astronomy-filter.ts
 * Description: Suggests lighting and astronomy categories from a free-text description, and filters viewpoints by those categories with OR logic.
 * Inputs: A description string for suggestions, or a list of viewpoints and selected lighting categories for filtering.
 * Outputs: Returns the matching category values for a description, or the viewpoints that match any selected category.
 * Author: Audrey Facer
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-26
 */

import {
  lightingAstronomyCategories,
  type LightingAstronomyCategory,
  type Viewpoint,
} from "../../lib/mock-viewpoints";

// Block: keyword list for meteor shower names, which count toward both dark sky and seasonal events.
const meteorShowerKeywords = [
  "meteor shower",
  // Shower names are matched one by one because listings often use only the shower name.
  "perseids",
  "geminids",
  "lyrids",
  "orionids",
  "leonids",
  "quadrantids",
  "eta aquariids",
];

// Block: maps each lighting category to the phrases that suggest it, matched as substrings.
const descriptionKeywords: Record<LightingAstronomyCategory, string[]> = {
  // Words that signal a sunrise or dawn shot.
  sunrise: ["sunrise", "sun rise", "dawn", "morning light"],
  sunset: ["sunset", "sun set", "dusk"],
  // Golden hour is one exact phrase, so only that wording suggests the category.
  "golden-hour": ["golden hour"],
  // Moon phrases, including the spaced spelling, so moon rise and moonrise both match.
  moonrise: ["moonrise", "moon rise", "moonset", "moon set", "moonlight"],
  // Block: dark sky terms; this list also pulls in meteor showers and starry phrases.
  "dark-sky": [
    "dark sky",
    "dark-sky",
    "stargaz",
    "milky way",
    // Adds the meteor shower names so a meteor shower listing also counts as dark sky.
    ...meteorShowerKeywords,
    // Broad night-time phrases; plain stars is included for loose matches.
    "night sky",
    "stars",
  ],
  // Stargazing reuses the stargaz stem so that wording suggests this category too.
  stargazing: ["stargaz"],
  // Block: calendar-based sky events such as solstices and eclipses; meteor showers are shared here too.
  "seasonal-events": [
    "solstice",
    "equinox",
    // Meteor showers also count as seasonal events.
    ...meteorShowerKeywords,
    "lunar eclipse",
    "solar eclipse",
    "seasonal",
  ],
  // Block: urban night-light terms for the city-lights category.
  "city-lights": [
    "city lights",
    "citylight",
    "urban lights",
    "night skyline",
    // A bare skyline also counts, so daytime city shots that mention a skyline will match.
    "skyline",
  ],
};

// Block: returns the lighting categories whose phrases appear in a free-text description.
export function suggestLightingAstronomyCategories(
  // Free-text description the uploader typed.
  description: string,
): LightingAstronomyCategory[] {
  // Lower-cases the text so keyword matching ignores case.
  const normalizedDescription = description.toLowerCase();

  // Walks the categories in their declared order, so suggestions keep that order.
  return lightingAstronomyCategories
    // Keeps a category when any of its phrases appears in the description.
    .filter(({ value }) =>
      // Plain substring check of each phrase against the lower-cased text.
      descriptionKeywords[value].some((keyword) =>
        normalizedDescription.includes(keyword),
      ),
    )
    // Returns only the category values, dropping the rest of each category object.
    .map(({ value }) => value);
}

// Block: keeps viewpoints with at least one of the selected lighting categories, an OR filter.
export function filterViewpointsByLightingAstronomy(
  // Input list of viewpoints to narrow down.
  viewpoints: Viewpoint[],
  selectedCategories: LightingAstronomyCategory[],
): Viewpoint[] {
  // With no categories selected, the list is returned as is.
  if (selectedCategories.length === 0) return viewpoints;

  // Keeps a viewpoint if any of the selected categories is in its lighting tags.
  return viewpoints.filter((viewpoint) =>
    // One shared category is enough here, unlike the AND filter used for regular categories.
    selectedCategories.some((category) =>
      // Viewpoints with no lighting tags fail this check and drop out of the results.
      viewpoint.lightingAstronomy?.includes(category),
    ),
  );
}
