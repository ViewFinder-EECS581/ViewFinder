import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateViewpointInput } from "@/lib/validation/viewpoint";
import { isCategoryValue } from "@/lib/categories";
import { getMediaPaths } from "@/features/upload/media-paths";
import { AREA_MAX_LENGTH } from "@/lib/validation/viewpoint";

type Context = { params: Promise<{ id: string }> };

async function loadViewpoint(id: string) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: Response.json({ error: "Sign in first." }, { status: 401 }) };

  const { data: viewpoint, error } = await supabase
    .from("viewpoints")
    .select("user_id, latitude, longitude, media_path")
    .eq("id", id)
    .maybeSingle();
  if (error) return { error: Response.json({ error: "Try again." }, { status: 503 }) };
  if (!viewpoint) return { error: Response.json({ error: "That viewpoint no longer exists." }, { status: 404 }) };
  return { supabase, user, viewpoint };
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const loaded = await loadViewpoint(id);
  if (loaded.error) return loaded.error;
  const { supabase, user, viewpoint } = loaded;
  if (viewpoint.user_id !== user.id) {
    return Response.json({ error: "Only the creator can edit this viewpoint." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const validation = validateViewpointInput({
    ...body,
    latitude: viewpoint.latitude,
    longitude: viewpoint.longitude,
  });
  if (!validation.ok) {
    return Response.json({ error: "Fix the highlighted fields.", fieldErrors: validation.fieldErrors }, { status: 422 });
  }
  const area = typeof body?.area === "string" ? body.area.trim() : "";
  const categories = body?.categories;
  if (!area || area.length > AREA_MAX_LENGTH || !Array.isArray(categories) || !categories.every(isCategoryValue)) {
    return Response.json({ error: "Add an area and choose valid categories." }, { status: 400 });
  }

  const { data: updated, error } = await supabase
    .from("viewpoints")
    .update({
      title: validation.value.title,
      description: validation.value.description,
      description_text: validation.value.descriptionText,
      area,
    })
    .eq("id", id)
    .select("id");
  if (error) return Response.json({ error: "The changes could not be saved." }, { status: 503 });
  if (!updated?.length) return Response.json({ error: "This viewpoint can't be edited right now." }, { status: 403 });

  let { error: tagError } = await supabase.from("viewpoint_categories").delete().eq("viewpoint_id", id);
  if (!tagError && categories.length) {
    ({ error: tagError } = await supabase
      .from("viewpoint_categories")
      .insert([...new Set(categories)].map((category_value) => ({ viewpoint_id: id, category_value }))));
  }
  if (tagError) return Response.json({ error: "The categories could not be saved." }, { status: 503 });

  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const loaded = await loadViewpoint(id);
  if (loaded.error) return loaded.error;
  const { supabase, user, viewpoint } = loaded;
  if (viewpoint.user_id !== user.id && user.app_metadata?.role !== "admin") {
    return Response.json({ error: "You can't delete this viewpoint." }, { status: 403 });
  }

  const { data: images } = await supabase
    .from("viewpoint_images")
    .select("media_path, user_id")
    .eq("viewpoint_id", id);
  const owned = [
    { media_path: viewpoint.media_path, user_id: viewpoint.user_id },
    ...(images ?? []),
  ].filter(({ media_path, user_id }) => media_path?.split("/")[0] === user_id);
  const paths = [...new Set(owned.flatMap(({ media_path }) => getMediaPaths(media_path)))];
  const { error: storageError } = await supabase.storage
    .from(process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints")
    .remove(paths);
  if (storageError) console.error("Could not remove viewpoint media:", storageError.message);

  const { data: deleted, error } = await supabase.from("viewpoints").delete().eq("id", id).select("id");
  if (error) return Response.json({ error: "The viewpoint could not be deleted." }, { status: 503 });
  if (!deleted?.length) return Response.json({ error: "You can't delete this viewpoint." }, { status: 403 });

  return new Response(null, { status: 204 });
}
