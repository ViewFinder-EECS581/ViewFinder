import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  MAX_VIDEO_BYTES,
  MediaUploadError,
  validateMedia,
  type MediaMimeType,
} from "@/features/upload/upload-service";

import {
  processImage,
  IMAGE_CACHE_SECONDS,
} from "@/features/upload/process-image";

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
    !(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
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
    const header = new Uint8Array(
      await file.slice(0, 16).arrayBuffer(),
    );

    const type = validateMedia(header, file.type, file.size);
    const bytes = new Uint8Array(await file.arrayBuffer());

    const bucket =
      process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ??
      process.env.SUPABASE_STORAGE_BUCKET ??
      "viewpoints";

    const storage = supabase.storage.from(bucket);
    const id = randomUUID();

    // Preserve existing video upload behavior.
    if (type === "video/mp4" || type === "video/webm") {
      const path = `${user.id}/${id}.${extensionForType(type)}`;

      const { error: uploadError } = await storage.upload(
        path,
        bytes,
        {
          contentType: type,
          upsert: false,
        },
      );

      if (uploadError) {
        console.error("Video upload failed:", uploadError.message);

        return Response.json(
          { error: "The media could not be stored." },
          { status: 502 },
        );
      }

      return Response.json(
        {
          path,
          publicUrl: storage.getPublicUrl(path).data.publicUrl,
        },
        { status: 201 },
      );
    }

    // Generate both derivatives before uploading either.
    // Sharp applies EXIF orientation and removes embedded metadata.
    let processed: Awaited<ReturnType<typeof processImage>>;

    try {
      processed = await processImage(bytes);
    } catch {
      console.error("Image processing failed.");

      return Response.json(
        {
          error: "The photo could not be processed. Try a different image.",
        },
        { status: 400 },
      );
    }

    const path = `${user.id}/${id}-full.webp`;
    const thumbnailPath = `${user.id}/${id}-thumb.webp`;

    const options = {
      contentType: processed.contentType,
      cacheControl: IMAGE_CACHE_SECONDS,
      upsert: false,
    };

    // Remove any partially uploaded derivatives after a failure.
    async function cleanupImages() {
      try {
        const { error } = await storage.remove([
          path,
          thumbnailPath,
        ]);

        if (error) {
          console.error("Image cleanup failed:", error.message);
        }
      } catch {
        console.error("Image cleanup failed unexpectedly.");
      }
    }

    try {
      const { error: fullSizeError } = await storage.upload(
        path,
        processed.fullSize,
        options,
      );

      if (fullSizeError) {
        console.error(
          "Full-size image upload failed:",
          fullSizeError.message,
        );

        await cleanupImages();

        return Response.json(
          { error: "The full-size photo could not be stored." },
          { status: 502 },
        );
      }

      const { error: thumbnailError } = await storage.upload(
        thumbnailPath,
        processed.thumbnail,
        options,
      );

      if (thumbnailError) {
        console.error(
          "Thumbnail upload failed:",
          thumbnailError.message,
        );

        await cleanupImages();

        return Response.json(
          { error: "The thumbnail could not be stored. Please try again." },
          { status: 502 },
        );
      }
    } catch {
      console.error("Image storage failed unexpectedly.");

      await cleanupImages();

      return Response.json(
        { error: "The photo could not be stored. Please try again." },
        { status: 502 },
      );
    }

    // Only report success after both derivatives are stored.
    return Response.json(
      {
        path,
        publicUrl: storage.getPublicUrl(path).data.publicUrl,
        thumbnailPath,
        thumbnailUrl: storage.getPublicUrl(thumbnailPath).data.publicUrl,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof MediaUploadError) {
      return Response.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Unexpected media upload failure.");

    return Response.json(
      { error: "The media could not be read." },
      { status: 400 },
    );
  }
}