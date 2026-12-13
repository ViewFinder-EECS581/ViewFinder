// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import { distanceInMiles, type Coordinates } from "../map/near-me";

/** How far apart two same-named uploads can be and still be the same place. */
export const SAME_VIEWPOINT_RADIUS_METERS = 500;

const METERS_PER_MILE = 1609.344;
const METERS_PER_DEGREE_LATITUDE = 111_320;
// Shorter names must match exactly: "Hill" and "Mill" are different places.
const MIN_LENGTH_FOR_TYPO = 6;

/** "The Baker Wetlands!" and "baker wetland" both become "bakerwetland". */
export function normalizeViewpointName(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length > 1 && words[0] === "the") words.shift();
  const singular = words.map((word) =>
    word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word,
  );
  return singular.join("") || name.trim().toLowerCase();
}

/** True for one wrong, missing, extra or swapped letter. */
function isOneTypoApart(a: string, b: string): boolean {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    return (
      a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    );
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  return longer.length - shorter.length === 1 && shorter.slice(i) === longer.slice(i + 1);
}

export function isSameViewpointName(first: string, second: string): boolean {
  const a = normalizeViewpointName(first);
  const b = normalizeViewpointName(second);
  if (a === b) return true;
  // Numbers tell places apart: "Lookout 1" is not "Lookout 2".
  const digits = (value: string) => value.replace(/\D/g, "");
  return (
    Math.min(a.length, b.length) >= MIN_LENGTH_FOR_TYPO &&
    digits(a) === digits(b) &&
    isOneTypoApart(a, b)
  );
}

/** Latitude band that contains every possible match, to narrow the database query. */
export function sameViewpointLatitudeRange(latitude: number) {
  // Slightly wider than the radius; the exact distance is checked afterwards.
  const delta = (SAME_VIEWPOINT_RADIUS_METERS * 1.1) / METERS_PER_DEGREE_LATITUDE;
  return { min: latitude - delta, max: latitude + delta };
}

/** The closest candidate with a matching name within the radius, or null. */
export function findDuplicateViewpoint<T extends Coordinates & { name: string }>(
  candidates: readonly T[],
  upload: Coordinates & { name: string },
): T | null {
  let closest: T | null = null;
  let closestMeters = SAME_VIEWPOINT_RADIUS_METERS;
  for (const candidate of candidates) {
    if (!isSameViewpointName(candidate.name, upload.name)) continue;
    const meters = distanceInMiles(upload, candidate) * METERS_PER_MILE;
    if (meters <= closestMeters) {
      closest = candidate;
      closestMeters = meters;
    }
  }
  return closest;
}