/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/find-existing-viewpoint.ts
 * Description: Queries the saved viewpoints near an upload's latitude and returns the one it would duplicate, if any.
 * Inputs: A server Supabase client and the title and coordinates of the upload.
 * Outputs: Returns the id and name of the duplicate viewpoint, or null, or throws on a database error.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-12-12
 */

import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { findDuplicateViewpoint, sameViewpointLatitudeRange } from "./duplicate-viewpoint";

// Block: standard text for duplicate-upload errors, shared with callers.
export const DUPLICATE_MESSAGE = "This viewpoint already exists.";

// Block: the id and name of a saved viewpoint that an upload would duplicate.
export type ExistingViewpoint = { id: string; name: string };

/** The saved viewpoint this upload would duplicate, if any. */
// Block: queries the viewpoints table near the upload's latitude and returns the duplicate, if any.
export async function findExistingViewpoint(
  // Server Supabase client, passed in so the caller controls the session.
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  // Title and coordinates of the upload being checked.
  upload: { title: string; latitude: number; longitude: number },
): Promise<ExistingViewpoint | null> {
  // Gets the latitude band that could contain a duplicate.
  const latitudes = sameViewpointLatitudeRange(upload.latitude);
  // "*" because older rows may keep the name in a column newer databases lack.
  // Selects from the viewpoints table, with the columns fetched below.
  const { data, error } = await supabase
    // Reads the viewpoints table.
    .from("viewpoints")
    // Fetches all columns so the title or the legacy name column can be read.
    .select("*")
    // Keeps rows at or above the lowest latitude in the band.
    .gte("latitude", latitudes.min)
    // Keeps rows at or below the highest latitude; this narrows the search cheaply in the database.
    .lte("latitude", latitudes.max);
  // Turns a database error into a thrown Error so the caller's error handling sees it.
  if (error) throw new Error(error.message);

  // Maps each row into the shape the matcher needs, with safe string and number conversions.
  const candidates = (data ?? []).map((row) => ({
    // Converts the id to a string to match the upload type.
    id: String(row.id),
    // Prefers the title column and falls back to the legacy name column.
    name: String(row.title ?? row.name ?? ""),
    // Converts the latitude from the database value to a number.
    latitude: Number(row.latitude),
    // Converts the longitude from the database value to a number.
    longitude: Number(row.longitude),
  }));
  // Finds the closest same-named candidate within the radius, using the upload's title.
  const match = findDuplicateViewpoint(candidates, { ...upload, name: upload.title });
  // Returns the id and name of the match, or null when there is none.
  return match ? { id: match.id, name: match.name } : null;
}