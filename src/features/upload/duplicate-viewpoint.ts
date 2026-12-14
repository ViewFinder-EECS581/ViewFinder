/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/duplicate-viewpoint.ts
 * Description: Decides whether an upload duplicates a saved viewpoint, by name similarity within 500 meters, and builds the latitude band used to narrow the query.
 * Inputs: Names and coordinates of the upload and of candidate viewpoints.
 * Outputs: Returns name normalisation, match checks, the query latitude range, and the nearest duplicate or null.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-12
 */

// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import { distanceInMiles, type Coordinates } from "../map/near-me";

/** How far apart two same-named uploads can be and still be the same place. */
// Block: 500 meter match radius, the distance inside which same-name uploads count as one place.
export const SAME_VIEWPOINT_RADIUS_METERS = 500;

// Conversion factor from miles to meters, used to compare the distance with the meter radius.
const METERS_PER_MILE = 1609.344;
// Approximate meters per degree of latitude, used to size the database query window.
const METERS_PER_DEGREE_LATITUDE = 111_320;
// Shorter names must match exactly: "Hill" and "Mill" are different places.
// Names shorter than six characters must match exactly; typo tolerance is not applied to them.
const MIN_LENGTH_FOR_TYPO = 6;

/** "The Baker Wetlands!" and "baker wetland" both become "bakerwetland". */
// Block: reduces a name to a lowercase key so spacing, case, punctuation and accents are ignored.
export function normalizeViewpointName(name: string): string {
  // Starts a chain that turns the name into a list of words.
  const words = name
    // Splits accented characters into a base letter and a separate accent mark.
    .normalize("NFKD")
    // Strips the combining accent marks, leaving plain letters.
    .replace(/\p{M}/gu, "")
    // Lower-cases the text so case differences do not count.
    .toLowerCase()
    // Turns an ampersand into the word and, so Tom & Jerry matches Tom and Jerry.
    .replace(/&/g, " and ")
    // Drops apostrophes so possessives and contractions join cleanly.
    .replace(/['’]/g, "")
    // Splits on anything that is not a letter or number, which removes punctuation and spacing.
    .split(/[^\p{L}\p{N}]+/u)
    // Removes empty pieces left by leading or doubled separators.
    .filter(Boolean);
  // Drops a leading the when more words follow, so The Lake matches Lake.
  if (words.length > 1 && words[0] === "the") words.shift();
  // Block: trims a plural s from longer words, so Lakes matches Lake.
  const singular = words.map((word) =>
    // Only words over three letters that end in s but not ss lose the s; glass is kept.
    word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word,
  );
  // Joins the words into one key; falls back to the trimmed raw name when nothing is left.
  return singular.join("") || name.trim().toLowerCase();
}

/** True for one wrong, missing, extra or swapped letter. */
// Block: true when two strings differ by one edit: a wrong, missing, extra or swapped letter.
function isOneTypoApart(a: string, b: string): boolean {
  let i = 0;
  // Walks forward over the shared prefix to find the first position where the strings differ.
  while (i < a.length && a[i] === b[i]) i++;
  // Equal-length strings can differ only by one substitution or one adjacent swap.
  if (a.length === b.length) {
    return (
      // Substitution: the rest of both strings after the mismatch must be identical.
      a.slice(i + 1) === b.slice(i + 1) ||
      // Adjacent swap: the two mismatched letters are reversed and the rest must be identical.
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    );
  }
  // Orders the two strings so the shorter one comes first.
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  // Lengths must differ by one and the rest must line up after the mismatch: an insert or delete.
  return longer.length - shorter.length === 1 && shorter.slice(i) === longer.slice(i + 1);
}

// Block: true when two names are the same place by normalised name or by one typo, digits equal.
export function isSameViewpointName(first: string, second: string): boolean {
  // Normalised form of the first name.
  const a = normalizeViewpointName(first);
  // Normalised form of the second name.
  const b = normalizeViewpointName(second);
  // Identical normalised names are a match straight away.
  if (a === b) return true;
  // Numbers tell places apart: "Lookout 1" is not "Lookout 2".
  // Pulls out the digits so numbered names like Lookout 1 and Lookout 2 are kept apart.
  const digits = (value: string) => value.replace(/\D/g, "");
  // Typo tolerance needs both names long enough, equal digits, and a single edit between them.
  return (
    Math.min(a.length, b.length) >= MIN_LENGTH_FOR_TYPO &&
    digits(a) === digits(b) &&
    isOneTypoApart(a, b)
  );
}

/** Latitude band that contains every possible match, to narrow the database query. */
// Block: latitude band that holds every possible duplicate, used to narrow the database query.
export function sameViewpointLatitudeRange(latitude: number) {
  // Slightly wider than the radius; the exact distance is checked afterwards.
  // Converts the radius in meters to a latitude span in degrees, with a 10 percent margin.
  const delta = (SAME_VIEWPOINT_RADIUS_METERS * 1.1) / METERS_PER_DEGREE_LATITUDE;
  // Returns the lower and upper latitude bounds around the upload's latitude.
  return { min: latitude - delta, max: latitude + delta };
}

/** The closest candidate with a matching name within the radius, or null. */
export function findDuplicateViewpoint<T extends Coordinates & { name: string }>(
  candidates: readonly T[],
  upload: Coordinates & { name: string },
): T | null {
  // Best match found so far, null until a candidate qualifies.
  let closest: T | null = null;
  // Starts at the radius so only candidates inside it can win.
  let closestMeters = SAME_VIEWPOINT_RADIUS_METERS;
  // Checks each candidate in turn.
  for (const candidate of candidates) {
    // Name must match first, since that is the cheaper check before the distance maths.
    if (!isSameViewpointName(candidate.name, upload.name)) continue;
    // Converts the haversine distance from miles to meters.
    const meters = distanceInMiles(upload, candidate) * METERS_PER_MILE;
    // Keeps the nearest candidate so far; an equal distance goes to the later candidate.
    if (meters <= closestMeters) {
      // Records the closer match and its distance for the next comparison.
      closest = candidate;
      closestMeters = meters;
    }
  }
  return closest;
}