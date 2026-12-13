import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MAX_PHOTOS_PER_VIEWPOINT, parseMediaReferences } from "@/features/upload/upload-service";
import { getMediaPaths } from "@/features/upload/media-paths";
import { verifyStoredMedia } from "@/features/upload/verify-stored-media";

// Adds already-uploaded photos to an existing viewpoint.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Sign in before adding photos." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { photos?: unknown } | null;
  const photos = Array.isArray(body?.photos) ? parseMediaReferences(body.photos, user.id) : null;
  if (!photos || photos.some(({ mediaPath }) => !/\.(png|jpg|webp)$/i.test(mediaPath))) {
    return Response.json({ error: "The uploaded photo reference is invalid." }, { status: 400 });
  }

  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints";
  // The files are already stored, so remove them whenever they can't be added.
  const mediaPaths = photos.flatMap(({ mediaPath }) => getMediaPaths(mediaPath));
  async function fail(error: string, status: number) {
    const { error: cleanupError } = await supabase.storage.from(bucket).remove(mediaPaths);
    if (cleanupError) console.error("Could not clean up uploaded photos:", cleanupError.message);
    return Response.json({ error }, { status });
  }

  const verified = await verifyStoredMedia(supabase.storage.from(bucket), mediaPaths).catch(() => null);
  if (verified === null) {
    return Response.json({ error: "Could not verify the uploaded photos. Try again." }, { status: 503 });
  }
  if (!verified) return fail("The uploaded photos could not be verified. Please upload them again.", 422);

  const [viewpoint, images] = await Promise.all([
    supabase.from("viewpoints").select("id").eq("id", id).maybeSingle(),
    supabase.from("viewpoint_images").select("position").eq("viewpoint_id", id),
  ]);
  if (viewpoint.error || images.error) {
    return fail("The photos could not be added. Try again.", 503);
  }
  if (!viewpoint.data) return fail("That viewpoint no longer exists.", 404);

  // Position 0 belongs to the cover photo, which leaves 1 through 9.
  const taken = new Set((images.data ?? []).map(({ position }) => position));
  const open = Array.from({ length: MAX_PHOTOS_PER_VIEWPOINT - 1 }, (_, index) => index + 1)
    .filter((position) => !taken.has(position));
  if (photos.length > open.length) {
    return fail(
      `A viewpoint can have up to ${MAX_PHOTOS_PER_VIEWPOINT} photos. There is room for ${open.length} more.`,
      409,
    );
  }

  const { error } = await supabase.from("viewpoint_images").insert(
    photos.map((photo, index) => ({
      viewpoint_id: id,
      image_url: supabase.storage.from(bucket).getPublicUrl(photo.mediaPath).data.publicUrl,
      media_path: photo.mediaPath,
      photo_name: photo.photoName,
      position: open[index],
    })),
  );
  if (error) {
    console.error("Could not add viewpoint photos:", error.message);
    return fail("The photos could not be added. Try again.", 503);
  }
  return Response.json({ added: photos.length }, { status: 201 });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in before removing photos." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { imageId?: unknown } | null;
  if (typeof body?.imageId !== "string") {
    return Response.json({ error: "Choose a photo to remove." }, { status: 400 });
  }
  const { data: image } = await supabase
    .from("viewpoint_images")
    .select("media_path, position, user_id")
    .eq("id", body.imageId)
    .eq("viewpoint_id", id)
    .maybeSingle();
  if (!image) return Response.json({ error: "That photo no longer exists." }, { status: 404 });
  if (image.position === 0) {
    return Response.json({ error: "The cover photo can't be removed." }, { status: 400 });
  }

  const { data: owner } = await supabase.from("viewpoints").select("user_id").eq("id", id).maybeSingle();
  if (image.user_id !== user.id && owner?.user_id !== user.id) {
    return Response.json({ error: "You can't remove this photo." }, { status: 403 });
  }

  if (image.media_path.split("/")[0] === image.user_id) {
    const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints";
    const { error: storageError } = await supabase.storage.from(bucket).remove(getMediaPaths(image.media_path));
    if (storageError) console.error("Could not remove photo media:", storageError.message);
  }

  const { data: deleted, error } = await supabase
    .from("viewpoint_images")
    .delete()
    .eq("id", body.imageId)
    .select("id");
  if (error) return Response.json({ error: "The photo could not be removed. Try again." }, { status: 503 });
  if (!deleted?.length) return Response.json({ error: "You can't remove this photo." }, { status: 403 });
  return new Response(null, { status: 204 });
}