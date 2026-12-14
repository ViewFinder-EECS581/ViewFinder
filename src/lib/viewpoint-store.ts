/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/viewpoint-store.ts
 * Description: Data layer for viewpoints: maps Supabase rows to the UI shape, loads categories and extra photos, and fetches viewpoint lists and single viewpoints with their ratings.
 * Inputs: Supabase rows from the viewpoints table, plus optional user id (list) or viewpoint id (single) from the caller.
 * Outputs: Returns mapped SubmittedViewpoint objects (or an array of them, or undefined when not found); throws on a failed main query.
 * Author: Ibaad Khatib
 * Collaborators: Aiman Boullaouz, Heidi Schieb, Lily Tran
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-11-19
 */

import type { Viewpoint } from "./mock-viewpoints";
import {
  richTextText,
  sanitizeRichTextJson,
} from "../features/viewpoints/rich-text";
import { createSupabaseBrowserClient } from "./supabase/client";
import type { Json } from "./supabase/database.types";
import { categoriesForValues } from "./categories";

// Block: whether a viewpoint's media is a photo or a video
export type ViewpointMediaType = "image" | "video";

// Block: a viewpoint as the UI uses it, with the saved description, owner and media fields
export type SubmittedViewpoint = Viewpoint & {
  // Rich text description in its cleaned form, ready to re-save or render
  description: ReturnType<typeof sanitizeRichTextJson>;
  // Video or image, derived from the file extension of the stored media path
  mediaType: ViewpointMediaType;
  // Name of the uploaded photo file as the user supplied it
  photoName: string;
  // Storage path of the media object, which is also used to find thumbnails
  photoPath: string;
  // User id of the person who published the viewpoint
  userId: string;
  // ISO timestamp for when the viewpoint was created
  createdAt: string;
};

// Block: a row exactly as returned by the Supabase viewpoints table, with optional joined data
export type ViewpointRow = {
  // Primary key of the viewpoints table row
  id: string;
  user_id: string;
  title: string;
  area: string;
  latitude: number;
  longitude: number;
  // Stored rich text JSON; it is sanitized again before the UI uses it
  description: Json;
  // Plain text copy saved with the row, for search and length checks
  description_text: string;
  image_url: string;
  media_path: string;
  photo_name: string;
  // Nullable in the database, so the UI sees undefined when no creator is set
  creator: string | null;
  // Nullable capture date, converted to undefined by the mapper below
  captured_at: string | null;
  // Set by the database when the row is inserted
  created_at: string;
  // Optional category rows, filled in by attachCategories before mapping
  categories?: { category_value: string }[];
  // Optional extra photo rows, filled in by attachImages on the detail page only
  images?: { image_url: string; position: number }[];
};

// Block: the columns fetched for viewpoint lists and detail; ratings and categories come from other queries
const VIEWPOINT_COLUMNS =
  "id,user_id,title,area,latitude,longitude,description,description_text,image_url,media_path,photo_name,creator,captured_at,created_at";

// Block: maps a row to the UI shape, using the row's own cover image URL
function fromRow(row: ViewpointRow): SubmittedViewpoint {
  // Passes the stored cover URL through the shared mapper
  return mapViewpointRow(row, row.image_url);
}

// Block: loads category values for a batch of rows in one query and attaches them to each row
async function attachCategories(rows: ViewpointRow[]): Promise<ViewpointRow[]> {
  // Empty input needs no network call, so return straight away
  if (rows.length === 0) return rows;
  // Uses the browser client to query the category join table
  const { data, error } = await createSupabaseBrowserClient()
    // Selects only the viewpoint id and category value, which is all the join needs
    .from("viewpoint_categories")
    .select("viewpoint_id,category_value")
    // One query for all rows, using an in filter instead of a query per row
    .in("viewpoint_id", rows.map(({ id }) => id));
  // Throws with the message so the caller shows a clear load error
  if (error) throw new Error(`Could not load viewpoint categories: ${error.message}`);

  // Groups the category rows by viewpoint id so each row gets its own list
  const byViewpoint = new Map<string, { category_value: string }[]>();
  // Walks every category row returned by the query
  for (const item of data ?? []) {
    // Appends the category to the list already collected for that viewpoint
    byViewpoint.set(item.viewpoint_id, [
      ...(byViewpoint.get(item.viewpoint_id) ?? []),
      { category_value: item.category_value },
    ]);
  }
  // Attaches each row's categories, defaulting to an empty list when there are none
  return rows.map((row) => ({ ...row, categories: byViewpoint.get(row.id) ?? [] }));
}

// A failure here (for example, the migration has not been run yet) still leaves
// the cover photo to show, so it does not fail the whole page.
// Block: loads the extra photos for one viewpoint, ordered by position
async function attachImages(row: ViewpointRow): Promise<ViewpointRow> {
  // Queries the photo table through the browser client
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoint_images")
    // Selects only the URL and position columns needed for the gallery
    .select("image_url,position")
    // Filters to photos that belong to this viewpoint
    .eq("viewpoint_id", row.id)
    // Sorts photos by their stored position so the gallery keeps the intended order
    .order("position");
  // A missing table or other error is logged and the page keeps going with the cover photo only
  if (error) {
    // Warns in the console instead of throwing, so the page still renders
    console.warn(`Could not load viewpoint photos: ${error.message}`);
    return row;
  }
  // Attaches the extra photos, or an empty list when there are none
  return { ...row, images: data ?? [] };
}

// Block: maps a database row to the Viewpoint shape the UI uses, given the cover image URL
export function mapViewpointRow(
  row: ViewpointRow,
  // Cover image URL passed in, so callers choose between the thumbnail and the original
  image: string,
): SubmittedViewpoint {
  // Cleans the stored description once here so every consumer receives the same sanitized copy
  const description = sanitizeRichTextJson(row.description);
  // Starts the returned object with the identifiers and location fields
  return {
    // Renames the database id field; the UI keeps the same id value
    id: row.id,
    // Copies the owner id, used to decide who can edit or delete
    userId: row.user_id,
    // Maps the database title column to the name field the UI uses
    name: row.title,
    // Area text as stored, shown on the card and the detail page
    area: row.area,
    // Latitude passed through unchanged from the database
    latitude: row.latitude,
    // Longitude passed through unchanged from the database
    longitude: row.longitude,
    // Plain text version of the description, used for card previews
    note: richTextText(description),
    // Keeps the sanitized rich text description for the detail page
    description,
    // Video when the media path ends in mp4 or webm, otherwise image
    mediaType: /\.(mp4|webm)$/i.test(row.media_path) ? "video" : "image",
    // Cover image URL used wherever only one photo is shown
    image,
    // The cover comes first even when it has no viewpoint_images row of its own,
    // which is the case once photos are added to a one-photo viewpoint.
    // Gallery list is built only when extra photo rows exist, otherwise left undefined
    images: row.images?.length
      // Cover first, then the extra photos in position order, with duplicate URLs removed
      ? [...new Set([
          // The cover image is always the first gallery entry, even with no photo row of its own
          row.image_url,
          ...[...row.images]
            // Sorts a copy of the photo rows by position, leaving the original array untouched
            .sort((a, b) => a.position - b.position)
            .map(({ image_url }) => image_url),
        // Drops duplicate and empty URLs so the gallery never shows the same photo twice
        ])].filter(Boolean)
      // No extra photos, so the gallery field stays undefined and the UI shows only the cover
      : undefined,
    // Original photo file name, kept on the mapped object
    photoName: row.photo_name,
    // Storage path of the media object, kept so it can be edited or deleted later
    photoPath: row.media_path,
    // Creator credit, converted from null to undefined for the UI
    creator: row.creator ?? undefined,
    // Capture date from the row, converted from null to undefined
    capturedAt: row.captured_at ?? undefined,
    // Created time as stored, used for sorting newest first
    createdAt: row.created_at,
    // Category values resolved against the catalog, which drops any value the catalog does not know
    categories: categoriesForValues((row.categories ?? []).map(({ category_value }) => category_value))
      // Returns just the value strings from the matched catalog entries
      .map(({ value }) => value),
    // Lighting and astronomy list, derived from the same category rows
    lightingAstronomy: categoriesForValues((row.categories ?? []).map(({ category_value }) => category_value))
      // Keeps only the entries in the lighting and astronomy group
      .filter(({ group }) => group === "lighting-astronomy")
      // Cast is needed because the group filter narrows the list at runtime, not in the type
      .map(({ value }) => value as never),
  // Closes the mapped object; rating fields are filled in later by the list query
  };
}

// Block: loads every viewpoint, optionally only one user's, newest first, with categories and ratings
export async function fetchSubmittedViewpoints(
  // Optional owner id narrows the result to one user's viewpoints; omitted means all of them
  userId?: string,
): Promise<SubmittedViewpoint[]> {
  // Starts a viewpoints query through the browser client
  const query = createSupabaseBrowserClient()
    .from("viewpoints")
    // Selects the columns the mapper needs, the same set the detail query uses
    .select(VIEWPOINT_COLUMNS);
  // Adds the owner filter when a user id is given, then runs the query
  const { data, error } = await (userId ? query.eq("user_id", userId) : query)
    // Newest viewpoints first
    .order("created_at", { ascending: false });

  // Throws on a real query failure so the page can show a load error
  if (error) {
    throw new Error(`Could not load viewpoints: ${error.message}`);
  }
  // Throws when the response has no data at all, which should not happen on success
  if (!data) {
    throw new Error("Supabase returned no viewpoint data.");
  }

  // Attaches categories to each row in one extra query
  const rows = await attachCategories(data as ViewpointRow[]);
  // Second query fetches the rating summary for all of these viewpoints
  const { data: ratings, error: ratingsError } = await createSupabaseBrowserClient()
    // Reads the summary view that already computes the average rating and review count
    .from("viewpoint_rating_summary")
    .select("viewpoint_id,average_rating,review_count")
    // Only asks for ratings of the viewpoints on this page, not the whole table
    .in("viewpoint_id", rows.map(({ id }) => id));
  // A ratings failure is logged, and the list still shows without ratings
  if (ratingsError) console.warn(`Could not load ratings: ${ratingsError.message}`);
  // Indexes the ratings by viewpoint id so each row can look up its own
  const byId = new Map((ratings ?? []).map((rating) => [rating.viewpoint_id, rating]));
  // Maps each row and merges in its rating
  return rows.map((row) => ({
    ...fromRow(row),
    // Average rating, undefined when the viewpoint has no ratings yet
    averageRating: byId.get(row.id)?.average_rating,
    // Review count defaults to 0 when there is no summary row
    reviewCount: byId.get(row.id)?.review_count ?? 0,
  }));
}

// Block: loads one viewpoint by id, returning undefined when it does not exist
export async function fetchSubmittedViewpoint(
  // Id of the one viewpoint to load
  id: string,
): Promise<SubmittedViewpoint | undefined> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoints")
    // Same column list as the list query, so both pages read one shape
    .select(VIEWPOINT_COLUMNS)
    // Filters to this viewpoint id, which is the primary key
    .eq("id", id)
    // maybeSingle returns null instead of erroring when no row matches
    .maybeSingle();

  // Throws on a real query failure so it is not confused with a missing viewpoint
  if (error) {
    throw new Error(`Could not load viewpoint: ${error.message}`);
  }

  // Returns undefined for a missing row so the page can show not found
  if (!data) return undefined;

  // Attaches categories to the single row before mapping
  const [row] = await attachCategories([data as ViewpointRow]);
  // Fetches the extra photos, then maps the row with its cover image
  return fromRow(await attachImages(row));
}

