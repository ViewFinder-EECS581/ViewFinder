/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/media-paths.ts
 * Description: Maps full-size WebP storage paths to their thumbnail paths and checks that an upload path belongs to the given user with an allowed file name.
 * Inputs: A storage path or URL, and for the ownership check a user id.
 * Outputs: Returns thumbnail paths or URLs (or undefined), the list of paths to store or delete, and a true or false path check.
 * Author: Aayush Gajakas
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-09
 */


// Block: matches the full-size WebP file name, which always has a paired thumbnail.
const OPTIMIZED_IMAGE_PATTERN =
  /-full\.webp$/i;

// Block: maps a full-size WebP path to its thumbnail path; returns undefined for any other file.
export function getThumbnailPath(
  mediaPath: string,
): string | undefined {
  // Only full-size WebP files have a thumbnail, so other paths return undefined.
  if (!OPTIMIZED_IMAGE_PATTERN.test(mediaPath)) {
    return undefined;
  }

  // Swaps the full-size suffix for the thumbnail suffix.
  return mediaPath.replace(
    OPTIMIZED_IMAGE_PATTERN,
    "-thumb.webp",
  );
}

// Block: the same mapping for full URLs, keeping the host and query string while changing the path.
export function getThumbnailUrl(
  imageUrl: string,
): string | undefined {
  // Parsing can fail on a malformed URL, so the function is guarded.
  try {
    // Parses the URL so that only its path needs to change.
    const url = new URL(imageUrl);

    // Gets the thumbnail path from the URL's path part.
    const thumbnailPath = getThumbnailPath(url.pathname);

    // Returns undefined when the path has no thumbnail.
    if (!thumbnailPath) {
      return undefined;
    }

    // Sets the new path on the parsed URL.
    url.pathname = thumbnailPath;

    // Returns the full URL text with the thumbnail path.
    return url.toString();
  // Malformed URLs are reported as undefined instead of throwing.
  } catch {
    return undefined;
  }
}

// Block: lists every storage path for an upload: the original, plus its thumbnail when one exists.
export function getMediaPaths(
  mediaPath: string,
): string[] {
  // Computes the thumbnail path if the file has one.
  const thumbnailPath = getThumbnailPath(mediaPath);

  // Returns both paths when a thumbnail exists, otherwise only the original.
  return thumbnailPath
    ? [mediaPath, thumbnailPath]
    : [mediaPath];
}

// Block: checks that a storage path belongs to the user and has a uuid name with an allowed extension.
export function isValidMediaPath(
  mediaPath: string,
  userId: string,
): boolean {
  // Storage paths are userId/filename, so the path must split into exactly two parts.
  const parts = mediaPath.split("/");

  if (parts.length !== 2 || parts[0] !== userId) {
    return false;
  }

  // Regex fragment for a standard lowercase uuid, made of hex digits and hyphens.
  const uuid =
    "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

  // Builds the full filename pattern: the uuid followed by an allowed extension or the full-size suffix.
  const pattern = new RegExp(
    `^${uuid}(?:\\.(?:png|jpg|webp|mp4|webm)|-full\\.webp)$`,
    "i",
  );

  // Checks the file name part against the pattern, ignoring case.
  return pattern.test(parts[1]);
}