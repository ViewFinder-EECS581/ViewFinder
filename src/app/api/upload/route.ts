import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  MAX_VIDEO_BYTES,
  MediaUploadError,
  validateMedia,
  type MediaMimeType,
} from "@/features/upload/upload-service";
import { stripImageMetadata } from "@/features/upload/strip-metadata";

export const runtime = "nodejs";

function extensionForType(type: MediaMimeType): string {
  switch (type) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
  }
}

export async function POST(request: Request) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    )
  ) {
    return Response.json(
      { error: "Media storage is not configured." },
      { status: 503 },
    );
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return Response.json(
      { error: "Media upload is unavailable." },
      { status: 503 },
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json(
      { error: "Sign in before uploading media." },
      { status: 401 },
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (
    contentLengthHeader &&
    Number.isFinite(Number(contentLengthHeader)) &&
    Number(contentLengthHeader) > MAX_VIDEO_BYTES + 1024 * 1024
  ) {
    return Response.json(
      { error: "The upload request exceeds the 50 MB limit." },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "The upload request must contain a photo or video." },
      { status: 400 },
    );
  }

  const file = formData.get("media");
  if (!(file instanceof File)) {
    return Response.json(
      { error: "The upload request must contain a photo or video." },
      { status: 400 },
    );
  }

  try {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const type = validateMedia(header, file.type, file.size);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const storedBytes =
      type === "video/mp4" || type === "video/webm"
        ? bytes
        : await stripImageMetadata(bytes, type);
    const extension = extensionForType(type);
    const path = `${user.id}/${randomUUID()}.${extension}`;
    const bucket =
      process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ??
      process.env.SUPABASE_STORAGE_BUCKET ??
      "viewpoints";

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(path, storedBytes, {
        contentType: type,
        upsert: false,
      });

    if (uploadError) {
      return Response.json(
        { error: "The media could not be stored." },
        { status: 502 },
      );
    }

    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return Response.json(
      { path, publicUrl: data.publicUrl },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof MediaUploadError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json(
      { error: "The media could not be read." },
      { status: 400 },
    );
  }
}
