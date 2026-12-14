/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/api/viewpoints/[id]/photos/route.ts
 * Description: Adds already-stored photos to an existing viewpoint (POST) and removes one non-cover photo from it (DELETE). Stored files are cleaned up whenever a request cannot complete.
 * Inputs: Route param id for the viewpoint. POST body has a photos array of media references. DELETE body has an imageId string. Requires a signed-in user.
 * Outputs: POST inserts viewpoint_images rows and returns {added} with status 201, or an error status. DELETE removes a row and its storage files, returning 204 or an error status.
 * Author: Heidi Schieb
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-12-12
 */

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MAX_PHOTOS_PER_VIEWPOINT, parseMediaReferences } from "@/features/upload/upload-service";
import { getMediaPaths } from "@/features/upload/media-paths";
import { verifyStoredMedia } from "@/features/upload/verify-stored-media";

// Adds already-uploaded photos to an existing viewpoint.
// Block: POST adds already-stored photos to a viewpoint and removes them again on any failure.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Resolves the dynamic route id; Next.js hands params over as a promise.
  const { id } = await params;
  // Creates the cookie-bound Supabase client for this request.
  const supabase = await createSupabaseServerClient();
  // Block: Reads the current user from the session so that only signed-in users can add photos.
  const {
    data: { user },
  // Asks Supabase for the user behind the session cookies.
  } = await supabase.auth.getUser();
  // Rejects the request with 401 when no user is signed in.
  if (!user) {
    return Response.json({ error: "Sign in before adding photos." }, { status: 401 });
  }

  // Parses the JSON body; invalid JSON becomes null so the check below rejects it.
  const body = (await request.json().catch(() => null)) as { photos?: unknown } | null;
  // Parses references only when photos is an array, checked against this user id.
  const photos = Array.isArray(body?.photos) ? parseMediaReferences(body.photos, user.id) : null;
  // Rejects a missing list and any reference whose extension is not png, jpg or webp.
  if (!photos || photos.some(({ mediaPath }) => !/\.(png|jpg|webp)$/i.test(mediaPath))) {
    return Response.json({ error: "The uploaded photo reference is invalid." }, { status: 400 });
  }

  // Reads the server-only bucket variable, unlike the public-first lookup in the upload route.
  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints";
  // The files are already stored, so remove them whenever they can't be added.
  // Expands each reference into every storage object path it owns, so cleanup removes all of them.
  const mediaPaths = photos.flatMap(({ mediaPath }) => getMediaPaths(mediaPath));
  // Block: Helper that deletes uploaded objects and returns the error response on each failure.
  async function fail(error: string, status: number) {
    // Removes the uploaded objects so a failed request does not leave orphaned files in storage.
    const { error: cleanupError } = await supabase.storage.from(bucket).remove(mediaPaths);
    // Logs a cleanup failure but still returns the original error to the user.
    if (cleanupError) console.error("Could not clean up uploaded photos:", cleanupError.message);
    // Returns the given error message and HTTP status as JSON.
    return Response.json({ error }, { status });
  }

  // Verifies the stored files; a thrown error becomes null, meaning the check could not run.
  const verified = await verifyStoredMedia(supabase.storage.from(bucket), mediaPaths).catch(() => null);
  if (verified === null) {
    // Returns 503 when verification could not run, so the user is asked to retry.
    return Response.json({ error: "Could not verify the uploaded photos. Try again." }, { status: 503 });
  }
  // Removes the files and returns 422 when verification ran and the files are invalid.
  if (!verified) return fail("The uploaded photos could not be verified. Please upload them again.", 422);

  // Block: Loads the viewpoint row and the existing photo positions in parallel.
  const [viewpoint, images] = await Promise.all([
    // Looks up the viewpoint by id only; this handler does not compare the viewpoint owner to the caller.
    supabase.from("viewpoints").select("id").eq("id", id).maybeSingle(),
    // Reads the positions already used by this viewpoint's photos, so new photos do not collide with them.
    supabase.from("viewpoint_images").select("position").eq("viewpoint_id", id),
  ]);
  if (viewpoint.error || images.error) {
    // Fails with 503 and cleans up when either lookup returned a database error.
    return fail("The photos could not be added. Try again.", 503);
  }
  // Returns 404 and cleans up when the viewpoint no longer exists.
  if (!viewpoint.data) return fail("That viewpoint no longer exists.", 404);

  // Position 0 belongs to the cover photo, which leaves 1 through 9.
  // Collects the taken positions into a set for fast membership checks.
  const taken = new Set((images.data ?? []).map(({ position }) => position));
  // Builds positions 1 through 9; position 0 is reserved for the cover photo.
  const open = Array.from({ length: MAX_PHOTOS_PER_VIEWPOINT - 1 }, (_, index) => index + 1)
    // Keeps only the free positions from that range.
    .filter((position) => !taken.has(position));
  // Blocks the request with 409 when more photos are sent than there are free slots.
  if (photos.length > open.length) {
    return fail(
      // Tells the user how many more photos fit; the cover photo at position 0 is not counted.
      `A viewpoint can have up to ${MAX_PHOTOS_PER_VIEWPOINT} photos. There is room for ${open.length} more.`,
      409,
    );
  }

  // Block: Inserts one viewpoint_images row per photo, each at the next free position.
  const { error } = await supabase.from("viewpoint_images").insert(
    photos.map((photo, index) => ({
      viewpoint_id: id,
      // Builds the public URL stored on the row from the media path.
      image_url: supabase.storage.from(bucket).getPublicUrl(photo.mediaPath).data.publicUrl,
      media_path: photo.mediaPath,
      photo_name: photo.photoName,
      // Gives each new photo the free position at the same index, so positions never clash.
      position: open[index],
    })),
  );
  // Checks the insert result before reporting success.
  if (error) {
    // Logs the insert error message for the operator.
    console.error("Could not add viewpoint photos:", error.message);
    // Removes the uploaded files and returns 503 when the rows could not be inserted.
    return fail("The photos could not be added. Try again.", 503);
  }
  // Returns the number of photos added with 201 Created.
  return Response.json({ added: photos.length }, { status: 201 });
}

// Block: DELETE removes one non-cover photo along with its stored files, if the caller may do so.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Resolves the route id from params, as POST does.
  const { id } = await params;
  // Gets the caller's session client, used for all database and storage calls below.
  const supabase = await createSupabaseServerClient();
  // Asks Supabase for the signed-in user.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Returns 401 when no user is signed in.
  if (!user) return Response.json({ error: "Sign in before removing photos." }, { status: 401 });

  // Parses the JSON body; invalid JSON becomes null and fails the check below.
  const body = (await request.json().catch(() => null)) as { imageId?: unknown } | null;
  // Rejects the request unless imageId is a string.
  if (typeof body?.imageId !== "string") {
    return Response.json({ error: "Choose a photo to remove." }, { status: 400 });
  }
  // Block: Loads the photo row, scoped to this viewpoint so an id from another viewpoint cannot match.
  const { data: image } = await supabase
    .from("viewpoint_images")
    .select("media_path, position, user_id")
    .eq("id", body.imageId)
    .eq("viewpoint_id", id)
    .maybeSingle();
  // Returns 404 when no matching photo row exists.
  if (!image) return Response.json({ error: "That photo no longer exists." }, { status: 404 });
  // Blocks removal of position 0, which is the cover photo.
  if (image.position === 0) {
    return Response.json({ error: "The cover photo can't be removed." }, { status: 400 });
  }

  // Loads the viewpoint owner so the caller can be checked against both the photo and the viewpoint.
  const { data: owner } = await supabase.from("viewpoints").select("user_id").eq("id", id).maybeSingle();
  // Allows removal only by the photo's uploader or the viewpoint's owner; anyone else is refused.
  if (image.user_id !== user.id && owner?.user_id !== user.id) {
    // Returns 403 for callers who are neither the uploader nor the owner.
    return Response.json({ error: "You can't remove this photo." }, { status: 403 });
  }

  // Deletes storage files only when the first path segment is the uploader id (their own folder).
  if (image.media_path.split("/")[0] === image.user_id) {
    // Reads the server-only bucket variable, as POST does.
    const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints";
    // Removes every storage object derived from the media path.
    const { error: storageError } = await supabase.storage.from(bucket).remove(getMediaPaths(image.media_path));
    // Logs a storage removal failure but keeps going, so the row is still deleted.
    if (storageError) console.error("Could not remove photo media:", storageError.message);
  }

  // Block: Deletes the photo row and returns its id, so an empty result means nothing was deleted.
  const { data: deleted, error } = await supabase
    // Deletes the viewpoint_images row by id.
    .from("viewpoint_images")
    .delete()
    .eq("id", body.imageId)
    .select("id");
  // Returns 503 when the row delete fails.
  if (error) return Response.json({ error: "The photo could not be removed. Try again." }, { status: 503 });
  // Returns 403 when no row was deleted, usually because the database blocked the delete.
  if (!deleted?.length) return Response.json({ error: "You can't remove this photo." }, { status: 403 });
  // Returns 204 No Content after a successful removal.
  return new Response(null, { status: 204 });
}