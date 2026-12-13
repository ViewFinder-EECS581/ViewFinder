import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateViewpointInput } from "@/lib/validation/viewpoint";
import { isCategoryValue } from "@/lib/categories";
import {
  getMediaPaths,
  getThumbnailPath,
} from "@/features/upload/media-paths";
import { parseMediaReferences } from "@/features/upload/upload-service";
import {
  DUPLICATE_MESSAGE,
  findExistingViewpoint,
} from "@/features/upload/find-existing-viewpoint";

const VIEWPOINT_COLUMNS =
  "id, title, area, latitude, longitude, description, description_text, image_url, media_path, photo_name, creator, captured_at, created_at";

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

function getStorageBucket() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ??
    process.env.SUPABASE_STORAGE_BUCKET ??
    "viewpoints"
  );
}

function toViewpoint(
  record: StoredViewpoint,
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
) {
  const bucket = getStorageBucket();

  const image =
    record.image_url?.startsWith("http")
      ? record.image_url
      : record.media_path
        ? supabase.storage
            .from(bucket)
            .getPublicUrl(record.media_path).data.publicUrl
        : "";

  return {
    id: record.id,
    name: record.title,
    area: record.area,
    latitude: record.latitude,
    longitude: record.longitude,
    note: record.description_text ?? "",
    image,
    creator: record.creator ?? undefined,
    capturedAt: record.captured_at ?? undefined,
    description: record.description,
    photoName: record.photo_name,
  };
}

function isConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export async function GET(request: Request) {
  if (!isConfigured()) {
    return Response.json(
      { error: "Supabase is not configured for this deployment." },
      { status: 503 },
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const id = new URL(request.url).searchParams.get("id");

    if (id) {
      const { data, error } = await supabase
        .from("viewpoints")
        .select(VIEWPOINT_COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;

      return Response.json({
        viewpoint: data
          ? toViewpoint(data as StoredViewpoint, supabase)
          : null,
      });
    }

    const { data, error } = await supabase
      .from("viewpoints")
      .select(VIEWPOINT_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    return Response.json({
      viewpoints: (data ?? []).map((record) =>
        toViewpoint(record as StoredViewpoint, supabase),
      ),
    });
  } catch (error) {
    console.error(
      "Could not load Supabase viewpoints:",
      error instanceof Error ? error.message : error,
    );

    return Response.json(
      {
        error:
          "Could not load shared viewpoints. Check the Supabase database setup.",
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  if (!isConfigured()) {
    return Response.json(
      { error: "Supabase is not configured for this deployment." },
      { status: 503 },
    );
  }

  let supabase;

  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    console.error("Could not create the Supabase client:", error);

    return Response.json(
      { error: "Supabase is not available right now." },
      { status: 503 },
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return Response.json(
      { error: "Sign in before saving a viewpoint." },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;

  try {
    const parsed: unknown = await request.json();

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error("The request must be a JSON object.");
    }

    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json(
      { error: "The request must be a JSON object." },
      { status: 400 },
    );
  }

  const validation = validateViewpointInput(body);

  if (!validation.ok) {
    return Response.json(
      {
        error: "Fix the highlighted fields.",
        fieldErrors: validation.fieldErrors,
      },
      { status: 422 },
    );
  }

  // mediaPath/photoName is the cover; extraPhotos holds any further photos.
  const extraPhotos = body.extraPhotos ?? [];
  const media = Array.isArray(extraPhotos)
    ? parseMediaReferences(
        [{ mediaPath: body.mediaPath, photoName: body.photoName }, ...extraPhotos],
        user.id,
      )
    : null;
  if (!media) {
    return Response.json(
      { error: "The uploaded media reference is invalid." },
      { status: 400 },
    );
  }
  const [{ mediaPath, photoName }] = media;

  const capturedAt =
    typeof body.capturedAt === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(body.capturedAt)
      ? body.capturedAt
      : null;

  const requestedCategories = body.categories ?? [];

  if (
    !Array.isArray(requestedCategories) ||
    requestedCategories.length > 17 ||
    !requestedCategories.every(isCategoryValue) ||
    new Set(requestedCategories).size !== requestedCategories.length
  ) {
    return Response.json(
      { error: "Choose valid categories." },
      { status: 400 },
    );
  }

  const displayName = user.user_metadata?.display_name;

  const creator =
    typeof displayName === "string" && displayName.trim()
      ? displayName.trim().slice(0, 100)
      : null;

  const mediaPaths = media.flatMap(({ mediaPath }) =>
    getMediaPaths(mediaPath),
  );

  const bucket = getStorageBucket();
  const storage = supabase.storage.from(bucket);

  try {
    const results = await Promise.all(
      mediaPaths.map((path) => storage.exists(path)),
    );

    if (results.some((result) => result.error || !result.data)) {
      const hasOptimizedPhoto = media.some(({ mediaPath }) =>
        Boolean(getThumbnailPath(mediaPath)),
      );

      return Response.json(
        {
          error: hasOptimizedPhoto
            ? "The uploaded photo is incomplete. Please upload it again."
            : "The uploaded media could not be verified. Please upload it again.",
        },
        { status: 422 },
      );
    }
  } catch {
    console.error("Could not verify viewpoint media.");
    return Response.json(
      { error: "Could not verify the uploaded media. Please try again." },
      { status: 503 },
    );
  }

  let duplicate;
  try {
    duplicate = await findExistingViewpoint(supabase, validation.value);
  } catch (lookupError) {
    console.error("Could not check for a duplicate viewpoint:", lookupError);
    await storage.remove(mediaPaths);
    return Response.json(
      { error: "The viewpoint could not be saved. Try again." },
      { status: 503 },
    );
  }

  if (duplicate) {
    await storage.remove(mediaPaths);
    return Response.json(
      { error: DUPLICATE_MESSAGE, duplicate },
      { status: 409 },
    );
  }

  const { data, error } = await supabase
    .from("viewpoints")
    .insert({
      id: randomUUID(),
      user_id: user.id,
      title: validation.value.title,
      area: "Uploaded viewpoint",
      latitude: validation.value.latitude,
      longitude: validation.value.longitude,
      description: validation.value.description,
      description_text: validation.value.descriptionText,
      media_path: mediaPath,
      image_url: storage.getPublicUrl(mediaPath).data.publicUrl,
      photo_name: photoName,
      creator,
      captured_at: capturedAt,
    })
    .select(VIEWPOINT_COLUMNS)
    .single();

  if (error) {
    console.error(
      "Could not save Supabase viewpoint:",
      error.message,
    );

    // Remove both derivatives when an optimized photo fails to save.
    const { error: cleanupError } = await storage.remove(mediaPaths);

    if (cleanupError) {
      console.error(
        "Could not clean up uploaded viewpoint media:",
        cleanupError.message,
      );
    }

    return Response.json(
      {
        error: cleanupError
          ? "The viewpoint could not be saved, and its uploaded media could not be removed."
          : "The viewpoint could not be saved. Check the Supabase database setup.",
      },
      { status: 503 },
    );
  }

  if (requestedCategories.length > 0) {
    const { error: categoryError } = await supabase
      .from("viewpoint_categories")
      .insert(
        requestedCategories.map((category_value) => ({
          viewpoint_id: data.id,
          category_value,
        })),
      );

    if (categoryError) {
      console.error(
        "Could not save viewpoint categories:",
        categoryError.message,
      );

      const { error: rollbackError } = await supabase
        .from("viewpoints")
        .delete()
        .eq("id", data.id);

      if (rollbackError) {
        console.error(
          "Could not roll back viewpoint:",
          rollbackError.message,
        );

        return Response.json(
          {
            error:
              "The viewpoint categories could not be saved, and the viewpoint could not be rolled back.",
          },
          { status: 503 },
        );
      }

      const { error: cleanupError } = await storage.remove(mediaPaths);

      if (cleanupError) {
        console.error(
          "Could not clean up uploaded viewpoint media:",
          cleanupError.message,
        );
      }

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

  if (media.length > 1) {
    const { error: imagesError } = await supabase.from("viewpoint_images").insert(
      media.map((item, position) => ({
        viewpoint_id: data.id,
        image_url: supabase.storage.from(bucket).getPublicUrl(item.mediaPath).data.publicUrl,
        media_path: item.mediaPath,
        photo_name: item.photoName,
        position,
      })),
    );
    if (imagesError) {
      console.error("Could not save viewpoint photos:", imagesError.message);
      await supabase.from("viewpoints").delete().eq("id", data.id);
      const { error: cleanupError } = await supabase.storage.from(bucket).remove(mediaPaths);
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

  return Response.json(
    {
      viewpoint: {
        ...toViewpoint(data as StoredViewpoint, supabase),
        categories: requestedCategories,
      },
    },
    { status: 201 },
  );
}