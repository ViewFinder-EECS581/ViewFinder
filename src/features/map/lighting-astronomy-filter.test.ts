import {
  lightingAstronomyCategories,
  type LightingAstronomyCategory,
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
  sunset: ["sunset", "sun set", "golden hour", "dusk"],
  moonrise: ["moonrise", "moon rise", "moonset", "moon set", "moonlight", "moon"],
  "dark-sky": [
    "dark sky",
    "dark-sky",
    "stargaz",
    "milky way",
    ...meteorShowerKeywords,
    "night sky",
    "stars",
  ],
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