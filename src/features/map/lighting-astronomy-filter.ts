import {
  lightingAstronomyCategories,
  type LightingAstronomyCategory,
  type Viewpoint,
} from "../../lib/mock-viewpoints";

const meteorShowerKeywords = [
  "meteor shower",
  "perseids",
  "geminids",
  "lyrids",
  "orionids",
  "leonids",
  "quadrantids",
  "eta aquariids",
];

const descriptionKeywords: Record<LightingAstronomyCategory, string[]> = {
  sunrise: ["sunrise", "sun rise", "dawn", "morning light"],
  sunset: ["sunset", "sun set", "dusk"],
  "golden-hour": ["golden hour"],
  moonrise: ["moonrise", "moon rise", "moonset", "moon set", "moonlight"],
  "dark-sky": [
    "dark sky",
    "dark-sky",
    "stargaz",
    "milky way",
    ...meteorShowerKeywords,
    "night sky",
    "stars",
  ],
  stargazing: ["stargaz"],
  "seasonal-events": [
    "solstice",
    "equinox",
    ...meteorShowerKeywords,
    "lunar eclipse",
    "solar eclipse",
    "seasonal",
  ],
  "city-lights": [
    "city lights",
    "citylight",
    "urban lights",
    "night skyline",
    "skyline",
  ],
};

export function suggestLightingAstronomyCategories(
  description: string,
): LightingAstronomyCategory[] {
  const normalizedDescription = description.toLowerCase();

  return lightingAstronomyCategories
    .filter(({ value }) =>
      descriptionKeywords[value].some((keyword) =>
        normalizedDescription.includes(keyword),
      ),
    )
    .map(({ value }) => value);
}

export function filterViewpointsByLightingAstronomy(
  viewpoints: Viewpoint[],
  selectedCategories: LightingAstronomyCategory[],
): Viewpoint[] {
  if (selectedCategories.length === 0) return viewpoints;

  return viewpoints.filter((viewpoint) =>
    selectedCategories.some((category) =>
      viewpoint.lightingAstronomy?.includes(category),
    ),
  );
}
