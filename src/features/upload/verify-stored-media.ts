/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/verify-stored-media.ts
 * Description: Checks that previously stored media files still exist and are valid, correctly named media with no leftover metadata.
 * Inputs: A storage object with a download method, and a list of storage paths.
 * Outputs: Resolves true when every file passes and false if any is missing or invalid; rethrows other storage errors.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-13
 */

import { stripImageMetadata } from "./strip-metadata";
import { validateMedia } from "./upload-service";

// Block: Minimal storage interface: only download is needed, so any client with that method fits
type MediaStorage = {
  download(
    path: string,
  ): PromiseLike<{ data: Blob | null; error: { status?: number } | null }>;
};

// Block: Maps file extensions to the MIME type they must carry, to check the name against content
const EXTENSION_TYPES: Record<string, string> = {
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
};

// Block: Confirms every stored file exists and is a valid media file of the type its name claims
export async function verifyStoredMedia(
  storage: MediaStorage,
  paths: string[],
): Promise<boolean> {
  // Check each path in turn; a single failing file makes the whole check fail
  for (const path of paths) {
    // Fetch the file from storage; the response carries either data or an error
    const { data, error } = await storage.download(path);
    // A 400 or 404 means the file is missing or the path is bad, so report false instead of throwing
    if (error?.status === 400 || error?.status === 404) return false;
    // Other storage errors, such as network failures, are rethrown for the caller to handle
    if (error) throw error;
    // No data and no error still means the file cannot be read, so report false
    if (!data) return false;
    // Read the whole blob into bytes for the header check and the metadata comparison
    const bytes = new Uint8Array(await data.arrayBuffer());
    // Parse or validation failures below mark this file invalid instead of failing the whole check
    try {
      // Validate the first 16 bytes and real size, labeling the blob with its declared type
      const type = validateMedia(bytes.subarray(0, 16), data.type, bytes.length);
      // The file extension must agree with the detected type, so a renamed file is rejected
      if (EXTENSION_TYPES[path.split(".").pop()!.toLowerCase()] !== type) return false;
      // WebP files still holding EXIF or XMP would change when stripped, so they are rejected
      if (
        type === "image/webp" &&
        // Stripping must return identical bytes, proving the stored WebP has no metadata left
        !Buffer.from(await stripImageMetadata(bytes, type)).equals(bytes)
      ) {
        return false;
      }
    // Any validation or parse error makes this file invalid
    } catch {
      return false;
    }
  }
  // Every path passed its checks
  return true;
}
