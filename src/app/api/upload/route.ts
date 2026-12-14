/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/api/upload/route.ts
 * Description: POST endpoint that validates one uploaded photo or video and stores it in Supabase Storage. Images are processed into a full-size WebP and a thumbnail, and both must be stored before success is reported.
 * Inputs: Multipart form body with a "media" File field. Request needs a signed-in Supabase user. Content-Length header is checked against the size limit.
 * Outputs: JSON with the stored path and public URL (plus thumbnail path and URL for images), status 201. Errors return JSON with status 400, 401, 413, 502 or 503. Writes objects to the storage bucket and removes partial uploads on failure.
 * Author: Ibaad Khatib
 * Collaborators: Aiman Boullaouz, Heidi Schieb, Aayush Gajakas
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-11-19
 */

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

// Block: Forces the Node.js runtime so the Sharp-based image processing can run.
export const runtime = "nodejs";

// Block: Maps a validated MIME type to the file extension used in the storage object path.
function extensionForType(type: MediaMimeType): string {
  // Picks the extension for the validated MIME type; the switch covers only the allowed types.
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

// Block: POST handler that stores one uploaded photo or video and returns its storage paths and URLs.
export async function POST(request: Request) {
  // Checks that the Supabase URL and a publishable or anon key are set before doing any work.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    // Returns 503 when media storage env vars are missing, so no user or file work is attempted.
    return Response.json(
      { error: "Media storage is not configured." },
      { status: 503 },
    );
  }

  // Holds the server Supabase client; it is assigned inside the try block below.
  let supabase;

  // Block: Creates the server Supabase client. A failure here means media upload is unavailable.
  try {
    // Creates the cookie-bound Supabase client that carries the signed-in session.
    supabase = await createSupabaseServerClient();
  } catch {
    return Response.json(
      { error: "Media upload is unavailable." },
      { status: 503 },
    );
  }

  // Block: Resolves the signed-in user. The user id becomes the top storage folder for this upload.
  const {
    data: { user },
  // Asks Supabase for the user behind the session cookies and reads the user object from the result.
  } = await supabase.auth.getUser();

  // Rejects with 401 when no user is signed in, since uploads must belong to someone.
  if (!user) {
    return Response.json(
      { error: "Sign in before uploading media." },
      { status: 401 },
    );
  }

  // Reads the declared Content-Length header so oversized bodies can be refused before parsing.
  const contentLengthHeader = request.headers.get("content-length");

  // Block: Early reject when the declared body is over the 50 MB video limit plus 1 MB of form overhead.
  if (
    // Compares the declared Content-Length with the video limit plus 1 MB of multipart overhead.
    contentLengthHeader &&
    Number.isFinite(Number(contentLengthHeader)) &&
    Number(contentLengthHeader) > MAX_VIDEO_BYTES + 1024 * 1024
  ) {
    return Response.json(
      { error: "The upload request exceeds the 50 MB limit." },
      { status: 413 },
    );
  }

  // Holds the parsed multipart form; it is assigned inside the try block below.
  let formData: FormData;

  // Block: Parses the multipart body. A broken body throws and is answered with 400 instead of a crash.
  try {
    // Parses the multipart body into FormData; malformed input throws and is caught below.
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "The upload request must contain a photo or video." },
      { status: 400 },
    );
  }

  // Reads the form field named media, which the upload form sends for every file.
  const file = formData.get("media");

  // Rejects the request unless the media field is a real File, not a plain text field.
  if (!(file instanceof File)) {
    return Response.json(
      { error: "The upload request must contain a photo or video." },
      { status: 400 },
    );
  }

  // Block: Main validation and storage path. MediaUploadError is returned with its own status code.
  try {
    // Reads only the first 16 bytes so the file signature can be checked without loading the whole file.
    const header = new Uint8Array(
      await file.slice(0, 16).arrayBuffer(),
    );

    // Checks the file signature, declared type and size. Returns the trusted MIME type or throws.
    const type = validateMedia(header, file.type, file.size);
    // Loads the full file into memory for upload; the size was already checked by validateMedia.
    const bytes = new Uint8Array(await file.arrayBuffer());

    // Picks the bucket name from env vars, public variable first, with viewpoints as the default.
    const bucket =
      process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ??
      process.env.SUPABASE_STORAGE_BUCKET ??
      "viewpoints";

    // Gets a handle on the chosen bucket for upload, public URL and removal calls.
    const storage = supabase.storage.from(bucket);
    // Generates a fresh UUID so each upload has a unique name and never overwrites another object.
    const id = randomUUID();

    // Preserve existing video upload behavior.
    // Branches to the video path, which stores the file unchanged with no image processing.
    if (type === "video/mp4" || type === "video/webm") {
      // Builds the video storage path under the uploader's folder, using the UUID and the extension.
      const path = `${user.id}/${id}.${extensionForType(type)}`;

      // Uploads the video with upsert disabled so an existing object is never overwritten.
      const { error: uploadError } = await storage.upload(
        path,
        bytes,
        {
          contentType: type,
          upsert: false,
        },
      );

      if (uploadError) {
        // Logs only the storage error message on failure, for the server operator.
        console.error("Video upload failed:", uploadError.message);

        // Returns 502 when the video could not be stored, without exposing storage internals.
        return Response.json(
          { error: "The media could not be stored." },
          { status: 502 },
        );
      }

      // Returns the stored video path and its public URL with 201 Created.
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
    // Holds the processed image result: a full-size WebP and a thumbnail buffer, both set below.
    let processed: Awaited<ReturnType<typeof processImage>>;

    try {
      // Runs image processing on the raw bytes, producing a full-size WebP and a thumbnail.
      processed = await processImage(bytes);
    } catch {
      // Logs a fixed message only, so no file contents or details reach the server logs.
      console.error("Image processing failed.");

      // Returns 400 when the image cannot be processed, so the user is asked for a different image.
      return Response.json(
        {
          error: "The photo could not be processed. Try a different image.",
        },
        { status: 400 },
      );
    }

    // Builds the full-size WebP storage path under the uploader's folder.
    const path = `${user.id}/${id}-full.webp`;
    // Builds the thumbnail path next to the full-size file, sharing the same UUID.
    const thumbnailPath = `${user.id}/${id}-thumb.webp`;

    // Shared upload options: WebP content type, long cache lifetime and upsert disabled.
    const options = {
      contentType: processed.contentType,
      cacheControl: IMAGE_CACHE_SECONDS,
      upsert: false,
    };

    // Remove any partially uploaded derivatives after a failure.
    // Block: Best-effort removal of any derivative that was stored, called on each failure path.
    async function cleanupImages() {
      try {
        // Deletes both derivative paths in one call; objects that were never stored are harmless.
        const { error } = await storage.remove([
          path,
          thumbnailPath,
        ]);

        if (error) {
          // Logs a cleanup failure so leftover objects can be found later.
          console.error("Image cleanup failed:", error.message);
        }
      } catch {
        // Logs an unexpected cleanup exception without rethrowing, so the error response still goes out.
        console.error("Image cleanup failed unexpectedly.");
      }
    }

    // Block: Uploads the full-size image, then the thumbnail. Any failure removes what was written.
    try {
      // Uploads the full-size image first; the thumbnail is only attempted after this succeeds.
      const { error: fullSizeError } = await storage.upload(
        path,
        processed.fullSize,
        options,
      );

      // Checks the full-size upload result and cleans up before returning 502 when it failed.
      if (fullSizeError) {
        console.error(
          "Full-size image upload failed:",
          fullSizeError.message,
        );

        // Removes both derivatives so a half-stored photo never stays in storage.
        await cleanupImages();

        return Response.json(
          { error: "The full-size photo could not be stored." },
          { status: 502 },
        );
      }

      // Uploads the thumbnail with the same options, reached only after the full-size upload succeeded.
      const { error: thumbnailError } = await storage.upload(
        thumbnailPath,
        processed.thumbnail,
        options,
      );

      // Handles a thumbnail failure the same way: remove both objects and report 502.
      if (thumbnailError) {
        console.error(
          "Thumbnail upload failed:",
          thumbnailError.message,
        );

        // Removes the already-stored full-size image, because the thumbnail failed after it.
        await cleanupImages();

        return Response.json(
          { error: "The thumbnail could not be stored. Please try again." },
          { status: 502 },
        );
      }
    } catch {
      // Logs a fixed message for unexpected storage exceptions, then cleans up.
      console.error("Image storage failed unexpectedly.");

      // Cleans up after an unexpected storage exception so no partial photo is left behind.
      await cleanupImages();

      return Response.json(
        { error: "The photo could not be stored. Please try again." },
        { status: 502 },
      );
    }

    // Only report success after both derivatives are stored.
    // Block: Success response with paths and URLs for both derivatives, sent only after both uploads.
    return Response.json(
      {
        // Returns the full-size path and URL along with the thumbnail path and URL, with 201 Created.
        path,
        publicUrl: storage.getPublicUrl(path).data.publicUrl,
        thumbnailPath,
        thumbnailUrl: storage.getPublicUrl(thumbnailPath).data.publicUrl,
      },
      { status: 201 },
    );
  // Block: Outer catch so any other error while handling the media still gets a response.
  } catch (error) {
    // MediaUploadError carries its own status and message, so it is returned to the user as-is.
    if (error instanceof MediaUploadError) {
      return Response.json(
        { error: error.message },
        { status: error.status },
      );
    }

    // Logs a fixed message for unexpected errors so no file details reach the logs.
    console.error("Unexpected media upload failure.");

    // Block: Unexpected read failures return 400, since a bad file is the most likely cause.
    return Response.json(
      { error: "The media could not be read." },
      { status: 400 },
    );
  }
}