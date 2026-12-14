/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/validation/viewpoint.ts
 * Description: Validates a submitted viewpoint (title, area, description, coordinates) and returns either cleaned values or one error message per bad field.
 * Inputs: Unknown request body or form data object with title, area, description (rich text JSON), latitude and longitude.
 * Outputs: Returns { ok: true, value } with sanitized, parsed fields, or { ok: false, fieldErrors }; validateViewpointRequest wraps this as a 200 or 422 response shape.
 * Author: Alice Mungamuri
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Tiptap documentation
 * Creation date: 2026-11-22
 */

import type { JSONContent } from "@tiptap/react";
// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import { richTextText, sanitizeRichTextJson } from "../../features/viewpoints/rich-text";

// One source of truth: the upload form calls this for instant feedback, and
// /api/viewpoints/validate calls it as the authoritative check.

// Block: input limits and coordinate ranges, enforced identically by the upload form and the server
export const TITLE_MAX_LENGTH = 80;
export const AREA_MAX_LENGTH = 80;
export const DESCRIPTION_MAX_LENGTH = 2000;
// Latitude range in decimal degrees, the valid span for any point on Earth
export const LATITUDE_MIN = -90;
export const LATITUDE_MAX = 90;
// Longitude range in decimal degrees, the valid span for any point on Earth
export const LONGITUDE_MIN = -180;
export const LONGITUDE_MAX = 180;

// Block: the field names that can carry a validation message, used as keys in the error map
export type ViewpointField = "title" | "description" | "latitude" | "longitude" | "area";
// Partial map, so only the fields that actually failed have a message
export type ViewpointFieldErrors = Partial<Record<ViewpointField, string>>;

// Block: the cleaned input the server accepts, with rich text reduced to a sanitized document
export type ValidViewpointInput = {
  title: string;
  area: string;
  // Sanitized rich text document, so no raw client JSON is stored or trusted
  description: JSONContent;
  // Plain text copy used for the required and length checks
  descriptionText: string;
  latitude: number;
  longitude: number;
};

// Block: the result of validation, either the cleaned value or the per field error messages
export type ViewpointValidationResult =
  | { ok: true; value: ValidViewpointInput }
  | { ok: false; fieldErrors: ViewpointFieldErrors };

// Accepts numbers or numeric strings (form fields are strings). Empty strings
// must be rejected explicitly because Number("") is 0, a "valid" coordinate.
// Block: converts a coordinate from a number or numeric string into a finite number, or null
function parseCoordinate(value: unknown): number | null {
  // Numbers pass through only when finite, so NaN and Infinity are rejected
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // Rejects non-string input and blank strings, since Number("") would silently become 0
  if (typeof value !== "string" || value.trim() === "") return null;
  // Parses numeric text, such as form values, into a number
  const parsed = Number(value);
  // Returns null for text that is not a finite number, so the caller can flag the field
  return Number.isFinite(parsed) ? parsed : null;
}

// Block: checks every field of the submitted viewpoint and collects one message per bad field
export function validateViewpointInput(input: unknown): ViewpointValidationResult {
  // Non-object input is treated as empty, so every required field is reported as missing
  const record =
    // Casts to a record so individual fields can be read by name
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  // Starts with no errors; each failed check adds its message
  const fieldErrors: ViewpointFieldErrors = {};

  // Trims the title so whitespace-only input counts as empty
  const title = typeof record.title === "string" ? record.title.trim() : "";
  // An empty title fails the required check
  if (!title) {
    fieldErrors.title = "Add a title.";
  // A title over the limit fails the length check, and the message quotes the limit
  } else if (title.length > TITLE_MAX_LENGTH) {
    fieldErrors.title = `Keep the title to ${TITLE_MAX_LENGTH} characters or fewer.`;
  }

  // Trims the area; unlike the title it is optional, so an empty area is allowed
  const area = typeof record.area === "string" ? record.area.trim() : "";
  // Rejects an over-long area but does not require one
  if (area.length > AREA_MAX_LENGTH) {
    fieldErrors.area = `Keep the neighborhood or city to ${AREA_MAX_LENGTH} characters or fewer.`;
  }

  // The limit applies to the visible text, so formatting marks and list
  // structure don't count against it. Sanitizing here also means the server
  // never trusts rich-text JSON straight from the client.
  // Sanitizes the rich text so only allowed nodes and marks survive; raw client JSON is never trusted
  const description = sanitizeRichTextJson(record.description);
  // Plain text of the cleaned document, used for the required and length checks
  const descriptionText = richTextText(description);
  // No visible text means no real description was entered
  if (!descriptionText) {
    fieldErrors.description = "Add a description.";
  // Length counts visible text only, so formatting marks do not count against the limit
  } else if (descriptionText.length > DESCRIPTION_MAX_LENGTH) {
    fieldErrors.description = "Keep the description to 2,000 characters or fewer.";
  }

  // Parses latitude, which may arrive as a string, and keeps null when it is not a number
  const latitude = parseCoordinate(record.latitude);
  // Latitude must be parsed and inside the valid range before it is accepted
  if (latitude === null || latitude < LATITUDE_MIN || latitude > LATITUDE_MAX) {
    fieldErrors.latitude = "Enter a valid latitude between -90 and 90.";
  }

  // Parses longitude the same way, since it can also arrive as a string
  const longitude = parseCoordinate(record.longitude);
  // Longitude must be parsed and inside the valid range before it is accepted
  if (longitude === null || longitude < LONGITUDE_MIN || longitude > LONGITUDE_MAX) {
    fieldErrors.longitude = "Enter a valid longitude between -180 and 180.";
  }

  // The null checks are already covered by fieldErrors; repeating them lets
  // TypeScript narrow latitude/longitude to number below.
  // Stops when any field failed or a coordinate is still null, so the types narrow safely
  if (Object.keys(fieldErrors).length > 0 || latitude === null || longitude === null) {
    // Returns only the field errors, so the form can show a message beside each bad field
    return { ok: false, fieldErrors };
  }

  // All checks passed, so the cleaned values are returned
  return {
    // Returns the sanitized description and the parsed numbers, never the raw input
    ok: true,
    value: { title, area, description, descriptionText, latitude, longitude },
  };
}

// Block: response shape for the validation endpoint, either 200 with the value or 422 with errors
export type ViewpointValidationResponse =
  | { status: 200; body: { viewpoint: ValidViewpointInput } }
  | { status: 422; body: { error: string; fieldErrors: ViewpointFieldErrors } };

// Kept outside route.ts so unit tests can cover the server's response shape
// without spinning up Next.js.
// Block: wraps the validation result in the HTTP status and body that the route returns
export function validateViewpointRequest(body: unknown): ViewpointValidationResponse {
  // Runs the same validator the upload form uses, so the server answer is the authoritative one
  const result = validateViewpointInput(body);
  // Any failure maps to a 422 response that carries the per field errors
  if (!result.ok) {
    // Top level message shown above the form when the fields are not valid
    return {
      status: 422,
      // Passes the per field errors back so each bad field can show its own message
      body: { error: "Fix the highlighted fields.", fieldErrors: result.fieldErrors },
    };
  }
  // Success maps to a 200 response that carries the cleaned viewpoint value
  return { status: 200, body: { viewpoint: result.value } };
}
