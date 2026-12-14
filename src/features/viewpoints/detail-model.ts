/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/detail-model.ts
 * Description: Pure helpers for the viewpoint detail page: id decoding, creator name fallback, alt text, coordinates, capture time, image list, and detail image URLs.
 * Inputs: Viewpoint fields (creator, name, area, images), raw route ids, coordinates, timestamp strings and image URLs.
 * Outputs: Returns formatted strings, arrays, booleans or rewritten URLs; no side effects.
 * Author: Heidi Schieb
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-22
 */

import type { Viewpoint } from "@/lib/mock-viewpoints";

// Fallback creator name shown when a viewpoint has no creator, so the UI never shows blank text
export const DEFAULT_CREATOR_NAME = "A ViewFinder member";

/** Route params can arrive percent-encoded; never throw on malformed input. */
// Block: Decodes the percent-encoded route id and trims it; bad escapes fall back to the raw value
export function normalizeViewpointId(rawId: string): string {
  // decodeURIComponent throws on malformed escapes such as a lone percent sign, so it is caught
  try {
    // Decode the id and trim stray whitespace
    return decodeURIComponent(rawId).trim();
  // Malformed escape: fall through to the raw value rather than throwing during render
  } catch {
    // Use the raw value trimmed, so the page can still try to find the viewpoint
    return rawId.trim();
  }
}

// Block: Returns the creator's display name, or the default when the stored name is missing or blank
export function getCreatorName(viewpoint: Pick<Viewpoint, "creator">): string {
  // Trim the stored name, treating a missing creator as an empty string
  const name = viewpoint.creator?.trim();
  // Blank names fall back to the default member label
  return name ? name : DEFAULT_CREATOR_NAME;
}

/** Alt text that says what the photo shows and where, not just the title. */
// Block: Alt text for a photo: names the viewpoint and its area so screen readers describe the place
export function getPhotoAltText(viewpoint: Pick<Viewpoint, "name" | "area">): string {
  // Swap middle dots for commas so the area reads naturally when spoken
  const place = viewpoint.area.replace(/\s*·\s*/g, ", ").trim();
  // Keep the place clause only when an area exists, so no empty phrase is read aloud
  return place
    // Full alt text naming the viewpoint and where it is
    ? `Photo of ${viewpoint.name}, a viewpoint in ${place}`
    // Name-only alt text when no area is stored
    : `Photo of ${viewpoint.name}`;
}

// Block: Formats coordinates with five decimals and hemisphere letters, such as 40.12345 N
export function formatCoordinates(latitude: number, longitude: number): string {
  // Absolute latitude with the N or S letter chosen from the sign; zero counts as north
  const lat = `${Math.abs(latitude).toFixed(5)}° ${latitude >= 0 ? "N" : "S"}`;
  // Same for longitude with E or W; zero counts as east
  const lng = `${Math.abs(longitude).toFixed(5)}° ${longitude >= 0 ? "E" : "W"}`;
  // Join latitude and longitude into one display string
  return `${lat}, ${lng}`;
}

/**
 * Formats a stored "YYYY-MM-DDTHH:mm" capture time, e.g. "Jun 3, 2024, 4:12 PM".
 * Returns undefined when the value is missing or not a real date, so a bad
 * stored value hides the line instead of showing "Invalid Date".
 */
// Block: Parses and validates the stored timestamp, then formats it for display
export function formatCapturedAt(value: string | undefined): string | undefined {
  // Match the leading date and time parts; any trailing text such as seconds is ignored
  const match = value && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  // Missing or non-matching input returns undefined so the caption line is hidden
  if (!match) return undefined;

  // Convert the matched strings to numbers in the order year, month, day, hour, minute
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  // Build a local-time Date; the month is zero-based, so subtract one
  const date = new Date(year, month - 1, day, hour, minute);
  // JS silently rolls impossible dates such as Feb 30 over, so the month must still match
  if (Number.isNaN(date.getTime()) || date.getMonth() !== month - 1) return undefined;

  // Format in the en-US locale with medium date and short time
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Every photo (or the one video) to show for a viewpoint, cover first. */
// Block: Lists the viewpoint's images, or the single cover image when no gallery exists
export function getViewpointImages(
  viewpoint: Pick<Viewpoint, "image" | "images">,
): string[] {
  // Use the full gallery when present; otherwise fall back to the single cover image
  const images = viewpoint.images?.length ? viewpoint.images : [viewpoint.image];
  // Drop empty entries so an unset URL never reaches an image tag
  return images.filter(Boolean);
}

// Block: Detail page width for sample Unsplash images, larger than the map card thumbnail
const SAMPLE_PHOTO_WIDTH = 1600;

// Block: Tells video URLs from image URLs by file extension, ignoring query strings
export function isVideoMediaUrl(mediaUrl: string): boolean {
  let pathname: string;
  try {
    // Parse against a placeholder origin so relative paths also work; the host is never requested
    pathname = new URL(mediaUrl, "https://viewfinder.invalid").pathname;
  // Unparseable input falls back to the text before any query string or hash
  } catch {
    // Strip query and hash so only the path decides the media kind
    pathname = mediaUrl.split(/[?#]/, 1)[0];
  }
  // Video only when the path ends in mp4 or webm, case insensitive
  return /\.(mp4|webm)$/i.test(pathname);
}

/**
 * Sample photos are Unsplash thumbnails sized for map cards (w=720). The
 * detail page asks the CDN for a larger rendition. Uploaded photos are already
 * the original file and are returned unchanged.
 */
// Block: Asks the Unsplash CDN for the larger rendition; uploaded image URLs are returned unchanged
export function getDetailImageUrl(image: string): string {
  // Invalid or relative URLs throw here, and the catch below returns them unchanged
  try {
    // Parse the URL so the hostname and query parameters can be inspected
    const url = new URL(image);
    // Only Unsplash URLs with a width parameter are rewritten to the larger size
    if (url.hostname === "images.unsplash.com" && url.searchParams.has("w")) {
      // Replace the width value and keep the rest of the URL exactly as it was
      url.searchParams.set("w", String(SAMPLE_PHOTO_WIDTH));
      // Return the rewritten absolute URL
      return url.toString();
    }
  } catch {
    // Not an absolute URL (for example a relative path): use it as-is.
  }
  // Anything else, including uploaded photos, keeps its original URL
  return image;
}