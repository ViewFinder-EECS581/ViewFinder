/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/api/viewpoints/route.ts
 * Description: Reads viewpoints (one by id, or the latest 100) in client shape and saves new viewpoints. Saving checks media, rejects duplicates, then writes the viewpoint, its categories and extra photos, rolling back on failure.
 * Inputs: GET: optional id query parameter. POST: JSON body with viewpoint fields, mediaPath, photoName, optional extraPhotos, capturedAt and categories. POST requires a signed-in user.
 * Outputs: GET returns {viewpoint} or {viewpoints}. POST returns 201 with the new viewpoint, or 400, 401, 409, 422 or 503 errors. Writes and may roll back database rows and storage objects.
 * Author: Aiman Boullaouz
 * Collaborators: Lily Tran, Aayush Gajakas, Heidi Schieb
 * Other sources: Claude Code (AI assistant), GitHub Copilot, Supabase documentation
 * Creation date: 2026-12-06
 */

import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateViewpointInput } from "@/lib/validation/viewpoint";
import { allCategories, isCategoryValue } from "@/lib/categories";
import { parseMediaReferences } from "@/features/upload/upload-service";
import {
  DUPLICATE_MESSAGE,
  findExistingViewpoint,
} from "@/features/upload/find-existing-viewpoint";
import { getMediaPaths } from "@/features/upload/media-paths";
import { verifyStoredMedia } from "@/features/upload/verify-stored-media";

// Block: Column list for viewpoints reads; it keeps queries to the fields the client uses.
const VIEWPOINT_COLUMNS =
  "id, title, area, latitude, longitude, description, description_text, image_url, media_path, photo_name, creator, captured_at, created_at";

// Block: Row shape returned by the viewpoints select, before conversion to the client shape.
type StoredViewpoint = {
  id: string;
  title: string;
  area: string;
  latitude: number;
  longitude: number;
  description: unknown;
  description_text: string | null;
  image_url: string | null;
  media_path: string | null;
  photo_name: string;
  creator: string | null;
  captured_at: string | null;
};

// Block: Resolves the bucket name: public env var, then server env var, then viewpoints.
function getStorageBucket() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ??
    process.env.SUPABASE_STORAGE_BUCKET ??
    "viewpoints"
  );
}

// Block: Converts a database row to the client viewpoint shape and resolves its image URL.
function toViewpoint(
  record: StoredViewpoint,
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
) {
  // Reads the bucket name used to build public URLs for stored media.
  const bucket = getStorageBucket();

  // Prefers an absolute stored image URL; otherwise builds a public URL from the media path.
  const image =
    // An absolute image_url on the row is used as it is.
    record.image_url?.startsWith("http")
      ? record.image_url
      // Builds a public URL from the media path when there is no absolute image URL.
      : record.media_path
        ? supabase.storage
            .from(bucket)
            .getPublicUrl(record.media_path).data.publicUrl
        // Uses an empty string when the row has neither an image URL nor a media path.
        : "";

  // Maps database column names to the field names the client UI uses.
  return {
    id: record.id,
    name: record.title,
    area: record.area,
    latitude: record.latitude,
    longitude: record.longitude,
    // Uses the plain-text note, defaulting to empty so the UI never receives null.
    note: record.description_text ?? "",
    image,
    // Uses undefined for a missing creator so optional UI fields behave correctly.
    creator: record.creator ?? undefined,
    // Uses undefined for a missing capture time, for the same reason.
    capturedAt: record.captured_at ?? undefined,
    description: record.description,
    photoName: record.photo_name,
  };
}

// Block: Checks that the Supabase URL and a key are set, mirroring the upload route check.
function isConfigured() {
  // Returns true only when the URL and either the publishable or the anon key are present.
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

// Block: GET loads one viewpoint by id, or the latest 100, and returns them in client shape.
export async function GET(request: Request) {
  // Returns 503 early when Supabase is not configured for this deployment.
  if (!isConfigured()) {
    return Response.json(
      { error: "Supabase is not configured for this deployment." },
      { status: 503 },
    );
  }

  // Wraps the whole read so any Supabase error becomes a 503 response instead of a crash.
  try {
    // Creates the Supabase client for this request.
    const supabase = await createSupabaseServerClient();
    // Reads the optional id query parameter; its presence switches to single-viewpoint mode.
    const id = new URL(request.url).searchParams.get("id");

    // Block: Single-viewpoint lookup used by the detail page.
    if (id) {
      // Selects the viewpoint by id; maybeSingle returns null instead of an error when no row matches.
      const { data, error } = await supabase
        .from("viewpoints")
        .select(VIEWPOINT_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      // Throws database errors so the catch block turns them into a 503.
      if (error) throw error;

      // Returns the converted viewpoint, or null when no row matches the id.
      return Response.json({
        viewpoint: data
          ? toViewpoint(data as StoredViewpoint, supabase)
          : null,
      });
    }

    // Block: Lists the 100 most recently created viewpoints, newest first, for the map.
    const { data, error } = await supabase
      .from("viewpoints")
      .select(VIEWPOINT_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(100);

    // Throws any list query error to the shared catch block.
    if (error) throw error;

    // Converts each row to the client shape; an empty result gives an empty list.
    return Response.json({
      viewpoints: (data ?? []).map((record) =>
        toViewpoint(record as StoredViewpoint, supabase),
      ),
    });
  // Block: Logs the failure and returns a generic 503 message that points at database setup.
  } catch (error) {
    // Logs the real error for the operator; the client only sees the generic text below.
    console.error(
      "Could not load Supabase viewpoints:",
      error instanceof Error ? error.message : error,
    );

    // Responds 503 with a message telling the operator to check the database setup.
    return Response.json(
      {
        error:
          "Could not load shared viewpoints. Check the Supabase database setup.",
      },
      { status: 503 },
    );
  }
}

// Block: POST saves a new viewpoint: validates input, verifies media, rejects duplicates, inserts.
export async function POST(request: Request) {
  // Returns 503 early when Supabase is not configured for this deployment.
  if (!isConfigured()) {
    return Response.json(
      { error: "Supabase is not configured for this deployment." },
      { status: 503 },
    );
  }

  // Holds the Supabase client; it is assigned inside the try block below.
  let supabase;

  try {
    // Creates the cookie-bound Supabase client for this request.
    supabase = await createSupabaseServerClient();
  } catch (error) {
    // Logs the client creation error for the operator before answering.
    console.error("Could not create the Supabase client:", error);

    return Response.json(
      { error: "Supabase is not available right now." },
      { status: 503 },
    );
  }

  // Block: Reads the signed-in user and any auth error from the session.
  const {
    // Reads the user object and the auth error from the session result.
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Returns 401 when auth fails or there is no user, since saving requires sign in.
  if (authError || !user) {
    return Response.json(
      { error: "Sign in before saving a viewpoint." },
      { status: 401 },
    );
  }

  // Declares the parsed body; it is typed as a record once it is checked below.
  let body: Record<string, unknown>;

  // Block: Parses the JSON body and insists on an object, not an array or a primitive value.
  try {
    // Parses the raw request body as JSON; invalid JSON throws into the catch below.
    const parsed: unknown = await request.json();

    // Rejects null, primitives and arrays, since fields are read by name.
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error("The request must be a JSON object.");
    }

    // Stores the checked object as the request body.
    body = parsed as Record<string, unknown>;
  // Returns 400 when the body is not valid JSON or not a JSON object.
  } catch {
    return Response.json(
      { error: "The request must be a JSON object." },
      { status: 400 },
    );
  }

  // Runs the shared validation for the viewpoint input fields.
  const validation = validateViewpointInput(body);

  // Stops the save when shared validation fails.
  if (!validation.ok) {
    // Returns 422 with per-field errors so the form can highlight invalid inputs.
    return Response.json(
      {
        error: "Fix the highlighted fields.",
        fieldErrors: validation.fieldErrors,
      },
      { status: 422 },
    );
  }

  // mediaPath/photoName is the cover; extraPhotos holds any further photos.
  // Reads extra photos from the body, defaulting to none, to support multi-photo saves.
  const extraPhotos = body.extraPhotos ?? [];
  // Block: Combines the cover and extra photos into one list; any invalid reference is rejected.
  const media = Array.isArray(extraPhotos)
    // Parses the cover plus extra photos; null means at least one reference was invalid.
    ? parseMediaReferences(
        // Puts the cover first, so it becomes the first media item and position 0.
        [{ mediaPath: body.mediaPath, photoName: body.photoName }, ...extraPhotos],
        user.id,
      )
    : null;
  // Returns 400 when any media reference failed to parse.
  if (!media) {
    return Response.json(
      { error: "The uploaded media reference is invalid." },
      { status: 400 },
    );
  }
  // Takes the cover's path and name, which are stored on the viewpoints row.
  const [{ mediaPath, photoName }] = media;
  // Expands every media item into all of its storage object paths, for later cleanup.
  const mediaPaths = media.flatMap((item) => getMediaPaths(item.mediaPath));

  // Block: Accepts capture time only in the exact YYYY-MM-DDTHH:MM format; anything else becomes null.
  const capturedAt =
    typeof body.capturedAt === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(body.capturedAt)
      ? body.capturedAt
      : null;

  // Reads the requested categories, defaulting to an empty list.
  const requestedCategories = body.categories ?? [];

  // Block: Checks that categories are an array of known values with no duplicates and not too many.
  if (
    // Rejects non-arrays; the checks after this assume an array.
    !Array.isArray(requestedCategories) ||
    // Rejects more categories than the catalog contains.
    requestedCategories.length > allCategories.length ||
    // Rejects any value that is not in the known category list.
    !requestedCategories.every(isCategoryValue) ||
    // Rejects duplicate categories, since each category is inserted once per viewpoint.
    new Set(requestedCategories).size !== requestedCategories.length
  ) {
    // Stops the save when the category list is invalid.
    return Response.json(
      // Returns 400 for an invalid category list.
      { error: "Choose valid categories." },
      { status: 400 },
    );
  }

  // Block: Builds the creator name from the user's display_name, trimmed and capped at 100 characters.
  const displayName = user.user_metadata?.display_name;

  // Uses the trimmed name capped at 100 characters, or null when no usable name is set.
  const creator =
    typeof displayName === "string" && displayName.trim()
      ? displayName.trim().slice(0, 100)
      : null;
  // Resolves the bucket name the same way the upload route does.
  const bucket = getStorageBucket();
  // Creates the storage handle used for verification, removal and public URLs.
  const storage = supabase.storage.from(bucket);

  // Block: Verifies the uploaded files; a failed check removes them and rejects the save.
  try {
    // Checks the stored media; a failed check removes the files and rejects the save.
    if (!(await verifyStoredMedia(storage, mediaPaths))) {
      // Removes the uploaded files when verification fails, so they are not left orphaned.
      await storage.remove(mediaPaths);
      return Response.json(
        // Explains to the user that the media failed verification and must be uploaded again.
        { error: "The uploaded media could not be verified. Please upload it again." },
        // Returns 422 when the stored media failed verification.
        { status: 422 },
      );
    }
  // Handles a verification that could not run at all.
  } catch {
    // Logs a fixed message for the operator; no file details are logged.
    console.error("Could not verify viewpoint media.");
    // Returns 503 when verification errored. Unlike the failed-check path, files are not removed here.
    return Response.json(
      { error: "Could not verify the uploaded media. Please try again." },
      { status: 503 },
    );
  }

  // Holds the duplicate lookup result; it is set only when an existing viewpoint matches.
  let duplicate;
  // Block: Looks for an existing viewpoint that matches this submission. A lookup error aborts with 503.
  try {
    // Checks for an existing duplicate using the validated viewpoint fields.
    duplicate = await findExistingViewpoint(supabase, validation.value);
  // Catches a failed duplicate lookup so the save is stopped instead of guessed at.
  } catch (lookupError) {
    // Logs the lookup error for the operator.
    console.error("Could not check for a duplicate viewpoint:", lookupError);
    // Removes the uploaded files because the save is being abandoned.
    await storage.remove(mediaPaths);
    // Returns 503 when the duplicate check failed, so the save is not attempted blindly.
    return Response.json(
      { error: "The viewpoint could not be saved. Try again." },
      { status: 503 },
    );
  }
  // Block: A duplicate removes the just-uploaded files and returns 409 with the existing viewpoint.
  if (duplicate) {
    // Deletes the new media, since the duplicate already has its own files.
    await storage.remove(mediaPaths);
    // Returns 409 with the duplicate message and the matching viewpoint.
    return Response.json({ error: DUPLICATE_MESSAGE, duplicate }, { status: 409 });
  }

  // Block: Inserts the viewpoint row with a new UUID, validated fields, cover media and creator.
  const { data, error } = await supabase
    // Inserts into the viewpoints table, selecting the columns back as one row.
    .from("viewpoints")
    .insert({
      // Generates the row's UUID in the handler rather than relying on a database default.
      id: randomUUID(),
      user_id: user.id,
      title: validation.value.title,
      // Uses a placeholder area when the user left the area blank.
      area: validation.value.area || "Uploaded viewpoint",
      latitude: validation.value.latitude,
      longitude: validation.value.longitude,
      description: validation.value.description,
      description_text: validation.value.descriptionText,
      media_path: mediaPath,
      // Stores the public URL of the cover media on the row for display.
      image_url: storage.getPublicUrl(mediaPath).data.publicUrl,
      photo_name: photoName,
      // Stores the creator name built earlier, or null when none is available.
      creator,
      // Stores the capture time as given, or null when it was not provided.
      captured_at: capturedAt,
    })
    .select(VIEWPOINT_COLUMNS)
    // Expects exactly one inserted row back, which is then converted for the response.
    .single();

  // Block: On insert failure, removes the uploaded files and reports whether that cleanup also failed.
  if (error) {
    // Logs the insert error message for the operator.
    console.error("Could not save Supabase viewpoint:", error.message);
    // Removes the uploaded cover and extra media after the failed insert, so nothing is orphaned.
    const { error: cleanupError } = await storage.remove(mediaPaths);
    // Checks whether the media cleanup also failed.
    if (cleanupError) {
      // Logs the cleanup failure separately so an operator can find the leftover files.
      console.error(
        "Could not clean up uploaded viewpoint media:",
        cleanupError.message,
      );
    }

    // Chooses the error message depending on whether the media cleanup also failed.
    return Response.json(
      {
        error: cleanupError
          ? "The viewpoint could not be saved, and its uploaded media could not be removed."
          : "The viewpoint could not be saved. Check the Supabase database setup.",
      },
      { status: 503 },
    );
  }

  // Block: Saves category tags for the new viewpoint. On failure, rolls back the viewpoint row.
  if (requestedCategories.length > 0) {
    // Inserts one category tag row per requested category for the new viewpoint.
    const { error: categoryError } = await supabase
      .from("viewpoint_categories")
      .insert(
        requestedCategories.map((category_value) => ({
          viewpoint_id: data.id,
          category_value,
        })),
      );

    // Handles a failed tag insert by rolling the viewpoint back.
    if (categoryError) {
      // Logs the tag insert error before the rollback is attempted.
      console.error("Could not save viewpoint categories:", categoryError.message);
      // Deletes the just-inserted viewpoint row to undo the save.
      const { error: rollbackError } = await supabase
        .from("viewpoints")
        .delete()
        .eq("id", data.id);
      // Checks whether the rollback itself failed, since the viewpoint may now exist without its tags.
      if (rollbackError) {
        // Logs the rollback failure so an operator can clean up the leftover viewpoint.
        console.error("Could not roll back viewpoint:", rollbackError.message);
        return Response.json(
          {
            error:
              "The viewpoint categories could not be saved, and the viewpoint could not be rolled back.",
          },
          { status: 503 },
        );
      }
      // Removes the uploaded media after the viewpoint was rolled back.
      const { error: cleanupError } = await storage.remove(mediaPaths);
      // Returns 503 with a message that says whether the media cleanup also failed.
      return Response.json(
        {
          error: cleanupError
            ? "The categories could not be saved, and the uploaded media could not be removed."
            : "The viewpoint categories could not be saved. Check the Supabase database setup.",
        },
        { status: 503 },
      );
    }
  }

  // Block: Saves extra photos to viewpoint_images for multi-photo submissions, rolling back on failure.
  if (media.length > 1) {
    // Inserts one image row per media item; the cover is inserted here too, at position 0.
    const { error: imagesError } = await supabase.from("viewpoint_images").insert(
      // Assigns each photo its array index as its position, so the cover lands at position 0.
      media.map((item, position) => ({
        viewpoint_id: data.id,
        image_url: storage.getPublicUrl(item.mediaPath).data.publicUrl,
        media_path: item.mediaPath,
        photo_name: item.photoName,
        position,
      })),
    );
    // Checks whether the image insert failed.
    if (imagesError) {
      // Logs the image insert error for the operator.
      console.error("Could not save viewpoint photos:", imagesError.message);
      // Deletes the viewpoint row to undo a partial save; this delete's own error is not checked.
      await supabase.from("viewpoints").delete().eq("id", data.id);
      // Removes the uploaded media files that belong to this failed submission.
      const { error: cleanupError } = await storage.remove(mediaPaths);
      return Response.json(
        {
          error: cleanupError
            ? "The photos could not be saved, and the uploaded files could not be removed."
            : "The viewpoint photos could not be saved. Check the Supabase database setup.",
        },
        { status: 503 },
      );
    }
  }

  // Block: Returns the new viewpoint in client shape with its categories, using 201 Created.
  return Response.json(
    {
      viewpoint: {
        // Converts the saved row to the client shape and attaches the categories that were saved.
        ...toViewpoint(data as StoredViewpoint, supabase),
        // Echoes back the category values that were saved for this viewpoint.
        categories: requestedCategories,
      },
    },
    // Responds 201 Created with the new viewpoint.
    { status: 201 },
  );
}