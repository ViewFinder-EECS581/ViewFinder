/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/api/viewpoints/[id]/route.ts
 * Description: Handles PATCH (edit text fields, area and categories; creator only) and DELETE (remove the viewpoint with its owned media; creator or admin) for one viewpoint.
 * Inputs: Route param id. PATCH body has title, description, area and categories fields. Requires a signed-in user.
 * Outputs: PATCH returns {ok: true}, or 403, 404, 422, 400, 503 errors. DELETE returns 204, or 403, 404, 503 errors. Updates or deletes database rows and removes storage objects.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-12-13
 */

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateViewpointInput } from "@/lib/validation/viewpoint";
import { isCategoryValue } from "@/lib/categories";
import { getMediaPaths } from "@/features/upload/media-paths";
import { AREA_MAX_LENGTH } from "@/lib/validation/viewpoint";

// Block: Type for the route context; params is a promise that resolves to the viewpoint id.
type Context = { params: Promise<{ id: string }> };

// Block: Shared loader that gets the signed-in user and the viewpoint row for PATCH and DELETE.
async function loadViewpoint(id: string) {
  // Creates the cookie-bound Supabase client for this request.
  const supabase = await createSupabaseServerClient();
  const {
    // Reads the signed-in user from the session.
    data: { user },
  } = await supabase.auth.getUser();
  // Returns a 401 response object instead of throwing, so each handler can return it directly.
  if (!user) return { error: Response.json({ error: "Sign in first." }, { status: 401 }) };

  // Block: Loads only the columns needed for the ownership check and the coordinates used in validation.
  const { data: viewpoint, error } = await supabase
    .from("viewpoints")
    .select("user_id, latitude, longitude, media_path")
    .eq("id", id)
    .maybeSingle();
  // Returns 503 when the lookup itself fails; this is separate from the row not existing.
  if (error) return { error: Response.json({ error: "Try again." }, { status: 503 }) };
  // Returns 404 when no viewpoint has this id.
  if (!viewpoint) return { error: Response.json({ error: "That viewpoint no longer exists." }, { status: 404 }) };
  // Hands back the client, user and row, so the handlers do not repeat the lookup.
  return { supabase, user, viewpoint };
}

// Block: PATCH updates a viewpoint's text fields, area and categories. Only the creator may edit.
export async function PATCH(request: Request, { params }: Context) {
  // Reads the route id from the promise params.
  const { id } = await params;
  // Loads the viewpoint and the caller, or returns the early error response.
  const loaded = await loadViewpoint(id);
  // Passes the loader's error response through unchanged.
  if (loaded.error) return loaded.error;
  // Unpacks the loader result for the rest of the handler.
  const { supabase, user, viewpoint } = loaded;
  // Refuses the edit unless the signed-in user is the viewpoint's creator.
  if (viewpoint.user_id !== user.id) {
    // Returns 403 when the caller is not the creator.
    return Response.json({ error: "Only the creator can edit this viewpoint." }, { status: 403 });
  }

  // Reads the JSON body; invalid JSON becomes null and fails validation below.
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // Validates the shared text fields, reusing the stored coordinates since they are not edited here.
  const validation = validateViewpointInput({
    ...body,
    latitude: viewpoint.latitude,
    longitude: viewpoint.longitude,
  });
  // Stops the update when shared validation fails.
  if (!validation.ok) {
    // Returns 422 with per-field errors so the form can highlight the bad inputs.
    return Response.json({ error: "Fix the highlighted fields.", fieldErrors: validation.fieldErrors }, { status: 422 });
  }
  // Trims the area string; it is checked separately from the shared viewpoint validation.
  const area = typeof body?.area === "string" ? body.area.trim() : "";
  // Reads the requested category list from the body.
  const categories = body?.categories;
  // Requires a non-empty area within the length limit and only known category values.
  if (!area || area.length > AREA_MAX_LENGTH || !Array.isArray(categories) || !categories.every(isCategoryValue)) {
    // Returns 400 when area or categories are invalid.
    return Response.json({ error: "Add an area and choose valid categories." }, { status: 400 });
  }

  // Block: Updates the row title, description, plain-text description and area; returns the id.
  const { data: updated, error } = await supabase
    .from("viewpoints")
    .update({
      title: validation.value.title,
      description: validation.value.description,
      description_text: validation.value.descriptionText,
      area,
    })
    // Limits the update to this viewpoint id.
    .eq("id", id)
    .select("id");
  // Returns 503 when the update fails with a database error.
  if (error) return Response.json({ error: "The changes could not be saved." }, { status: 503 });
  // Returns 403 when no row came back from the update, meaning it was blocked.
  if (!updated?.length) return Response.json({ error: "This viewpoint can't be edited right now." }, { status: 403 });

  // Block: Replaces the category tags by deleting the existing rows, then inserting the new list.
  let { error: tagError } = await supabase.from("viewpoint_categories").delete().eq("viewpoint_id", id);
  // Inserts new tags only when the delete succeeded and at least one category was sent.
  if (!tagError && categories.length) {
    ({ error: tagError } = await supabase
      .from("viewpoint_categories")
      // Removes duplicate categories with a Set before building the tag rows.
      .insert([...new Set(categories)].map((category_value) => ({ viewpoint_id: id, category_value }))));
  }
  // Returns 503 when either the tag delete or the tag insert failed.
  if (tagError) return Response.json({ error: "The categories could not be saved." }, { status: 503 });

  // Confirms the edit with ok true.
  return Response.json({ ok: true });
}

// Block: DELETE removes a viewpoint. The creator or an admin may do it.
export async function DELETE(_request: Request, { params }: Context) {
  // Reads the route id from the promise params.
  const { id } = await params;
  // Loads the viewpoint and the caller, or returns the early error response.
  const loaded = await loadViewpoint(id);
  if (loaded.error) return loaded.error;
  // Passes the loader's error response through unchanged.
  const { supabase, user, viewpoint } = loaded;
  // Allows deletion by the creator or a user whose app metadata role is admin.
  if (viewpoint.user_id !== user.id && user.app_metadata?.role !== "admin") {
    // Refuses deletion with 403 when the caller is neither the creator nor an admin.
    return Response.json({ error: "You can't delete this viewpoint." }, { status: 403 });
  }

  // Loads the uploaded image rows for this viewpoint so their storage files can be removed too.
  const { data: images } = await supabase
    .from("viewpoint_images")
    .select("media_path, user_id")
    .eq("viewpoint_id", id);
  // Builds the list of files the caller uploaded: cover and extra photos in the uploader folder.
  const owned = [
    { media_path: viewpoint.media_path, user_id: viewpoint.user_id },
    ...(images ?? []),
  ].filter(({ media_path, user_id }) => media_path?.split("/")[0] === user_id);
  // Expands each media path into all of its storage object paths and removes duplicates.
  const paths = [...new Set(owned.flatMap(({ media_path }) => getMediaPaths(media_path)))];
  // Deletes the stored objects from the server-only bucket before the row is deleted.
  const { error: storageError } = await supabase.storage
    .from(process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints")
    .remove(paths);
  // Logs a storage removal failure and continues, so the viewpoint row is still deleted.
  if (storageError) console.error("Could not remove viewpoint media:", storageError.message);

  // Deletes the viewpoint row and returns its id, so an empty result can be detected.
  const { data: deleted, error } = await supabase.from("viewpoints").delete().eq("id", id).select("id");
  // Returns 503 when the row delete fails.
  if (error) return Response.json({ error: "The viewpoint could not be deleted." }, { status: 503 });
  // Returns 403 when no row was deleted, usually because the database blocked it.
  if (!deleted?.length) return Response.json({ error: "You can't delete this viewpoint." }, { status: 403 });

  // Returns 204 No Content after a successful deletion.
  return new Response(null, { status: 204 });
}
