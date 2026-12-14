/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/exif.ts
 * Description: Reads GPS coordinates and capture time from a photo's metadata, returning only values that pass validity checks and never throwing.
 * Inputs: A photo as an ArrayBuffer or Uint8Array.
 * Outputs: Returns a PhotoMetadata object with optional latitude, longitude and capturedAt fields.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), exifr documentation
 * Creation date: 2026-11-22
 */

// Imports the exifr parser used to read metadata from photo files.
import { parse } from "exifr";

// Block: metadata this module extracts: optional GPS coordinates and capture time.
export type PhotoMetadata = {
  /** Signed decimal degrees (south and west are negative). */
  // Signed decimal latitude when GPS is valid; undefined otherwise.
  latitude?: number;
  // Signed decimal longitude when GPS is valid.
  longitude?: number;
  /**
   * When the photo was taken, as "YYYY-MM-DDTHH:mm" (the format of a
   * `datetime-local` input). EXIF stores camera-local wall-clock time without a
   * time zone, so this is deliberately not converted to UTC.
   */
  // Wall-clock capture time in form-field format, or undefined when there is no valid date.
  capturedAt?: string;
};

// Block: true only for finite numeric coordinates in range that are not the zero point.
export function isValidCoordinates(latitude: unknown, longitude: unknown): boolean {
  return (
    // Rejects values that are not numbers, such as strings from the parser.
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    // Rejects NaN and infinity.
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    // Latitude must stay between minus 90 and 90.
    latitude >= -90 &&
    latitude <= 90 &&
    // Longitude must stay between minus 180 and 180.
    longitude >= -180 &&
    longitude <= 180 &&
    // Many cameras write 0,0 when they had no GPS fix. That is not a real
    // viewpoint location, so treat it as "no location".
    // Zero and zero is the placeholder cameras write with no GPS fix, so it is rejected.
    !(latitude === 0 && longitude === 0)
  );
}

/**
 * Converts an EXIF date ("2024:06:03 16:12:09") to "2024-06-03T16:12".
 * Returns undefined for anything that is not a real calendar date/time.
 */
// Block: converts an EXIF date string to the form-field format, or undefined if invalid.
export function parseExifDateTime(value: unknown): string | undefined {
  // Non-string values cannot be dates, so they are rejected.
  if (typeof value !== "string") return undefined;

  // Matches EXIF dates with colons or dashes, a space or T separator, and an optional seconds part.
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(
    // Trims whitespace before matching.
    value.trim(),
  );
  // Returns undefined when the text does not look like a date and time.
  if (!match) return undefined;

  // Converts the captured groups to numbers in order: year, month, day, hour and minute.
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number);
  // Rejects out-of-range fields before a date object is built.
  if (year < 1900 || month < 1 || month > 12 || hour > 23 || minute > 59) {
    return undefined;
  }

  // Reject impossible dates such as February 30th (and the all-zero date that
  // some cameras write when their clock was never set).
  // Builds a UTC date to see whether the calendar date rolled over.
  const check = new Date(Date.UTC(year, month - 1, day));
  // A rolled-over month or day, such as February 30, means the date does not exist.
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return undefined;
  }

  // Helper that zero-pads numbers to a fixed width.
  const pad = (n: number) => String(n).padStart(2, "0");
  // Assembles the date in the form-field format with zero padding.
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

/**
 * Reads GPS location and capture time from a photo. Never throws: a photo
 * without EXIF (or with damaged EXIF) simply yields an empty result so the
 * user can fall back to entering the details by hand.
 */
export async function extractPhotoMetadata(
  // Accepts either an ArrayBuffer or a byte array, whichever the caller has.
  input: ArrayBuffer | Uint8Array,
): Promise<PhotoMetadata> {
  // Holds the parsed tags, undefined until parsing succeeds.
  let tags: Record<string, unknown> | undefined;
  // Parsing is guarded so damaged or missing EXIF cannot fail the upload.
  try {
    // Reads GPS, EXIF and TIFF tags from the photo.
    tags = await parse(input, {
      gps: true,
      exif: true,
      // Keeps values raw so dates stay as strings for parseExifDateTime to handle.
      tiff: true,
      // Keep raw values so dates stay as strings and we control the parsing.
      // Keeps tag values untranslated so coordinates arrive as plain numbers.
      reviveValues: false,
      translateValues: false,
    });
  // A parse failure returns an empty result so the user can enter the details by hand.
  } catch {
    return {};
  }
  // The parser returns nothing for files without EXIF, so an empty result is returned.
  if (!tags) return {};

  // Starts an empty result that fields are added to only when they are valid.
  const metadata: PhotoMetadata = {};

  // Copies the coordinates only if they pass the validity check.
  if (isValidCoordinates(tags.latitude, tags.longitude)) {
    // Casts the parsed value, which has already been checked as a number.
    metadata.latitude = tags.latitude as number;
    metadata.longitude = tags.longitude as number;
  }

  // Block: takes the original capture time first, then the create date, then the file's date time.
  const capturedAt =
    // Original capture time is the most accurate, so it is tried first.
    parseExifDateTime(tags.DateTimeOriginal) ??
    // Falls back to the creation time when the original is missing or invalid.
    parseExifDateTime(tags.CreateDate) ??
    // Last resort: the file's modification time.
    parseExifDateTime(tags.DateTime);
  // Adds the capture time only when one of the dates was valid.
  if (capturedAt) metadata.capturedAt = capturedAt;

  // Returns the metadata, which may have no fields at all.
  return metadata;
}