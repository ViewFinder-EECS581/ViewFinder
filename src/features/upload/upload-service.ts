/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/upload-service.ts
 * Description: Defines upload size and type limits, the media error class, and magic-byte detection and validation for photos and videos.
 * Inputs: Raw file header bytes, the declared MIME type and the file size from the upload request.
 * Outputs: Returns the detected MIME type, or throws MediaUploadError with a user-facing message; also returns friendly error text.
 * Author: Ibaad Khatib
 * Collaborators: Zain Cheema, Alice Mungamuri, Aiman Boullaouz, Heidi Schieb
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-19
 */

// Block: Upload limits: 10 MB per photo, 50 MB per video, 10 second clips, 10 photos per viewpoint
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
// Videos get a larger cap than photos because even a short clip is far bigger than a still image
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
// Maximum length in seconds for a recorded clip
export const MAX_RECORDING_SECONDS = 10;
// Upper bound on the number of photos one viewpoint can hold
export const MAX_PHOTOS_PER_VIEWPOINT = 10;

// Block: Allowed photo MIME types, the same formats the file picker accepts
export const ALLOWED_PHOTO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
// Only MP4 and WebM are accepted for video
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
// Block: Every accepted media type, photos first then videos, for allow-lists and the upload input
export const ALLOWED_MEDIA_TYPES = [
  ...ALLOWED_PHOTO_TYPES,
  ...ALLOWED_VIDEO_TYPES,
] as const;
// Comma-separated accept string for the photo-only file input
export const PHOTO_ACCEPT = ALLOWED_PHOTO_TYPES.join(",");
// Comma-separated accept string for the input that takes photos or videos
export const MEDIA_ACCEPT = ALLOWED_MEDIA_TYPES.join(",");

// Photo MIME type union derived from the allow-list, so the type and the list cannot drift apart
export type PhotoMimeType = (typeof ALLOWED_PHOTO_TYPES)[number];
// Video MIME type union derived from its allow-list
export type VideoMimeType = (typeof ALLOWED_VIDEO_TYPES)[number];
// Union of all media MIME types, derived the same way
export type MediaMimeType = (typeof ALLOWED_MEDIA_TYPES)[number];

// Block: Result of a successful upload: the storage path and the public URL
export type MediaUploadResult = {
  path: string;
  publicUrl: string;
};

// Block: Error type carrying an HTTP style status, used for every upload validation failure
export class MediaUploadError extends Error {
  constructor(
    message: string,
    // Status defaults to 400, meaning the request itself was bad
    readonly status = 400,
  ) {
    super(message);
  }
}

// Old name kept as an alias so photo-only callers can still import PhotoUploadError
export { MediaUploadError as PhotoUploadError };

// Block: Turns any thrown value into a user-safe message, with a friendly network error fallback
export function getFriendlyUploadError(error: unknown): string {
  // Network level failures, from fetch TypeErrors or matching text, get a connection hint instead
  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      /failed to fetch|network|load failed/i.test(error.message))
  ) {
    return "We couldn't reach media storage. Check your connection and try again.";
  }
  // Other errors with a message are shown as written, since validation messages are meant for users
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  // Nothing usable was thrown, so say plainly that no data was saved
  return "The upload failed. Nothing was saved.";
}

// Block: Identifies the real photo type from magic bytes, ignoring the browser-reported type
export function detectPhotoMimeType(bytes: Uint8Array): PhotoMimeType | null {
  // PNG signature: eight fixed bytes 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG starts with FF D8 FF, the start-of-image marker followed by another marker
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP is a RIFF container: bytes 0 to 3 read RIFF and bytes 8 to 11 read WEBP
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }

  // No known signature matched, so the caller will reject the file
  return null;
}

// Block: Identifies the real video type from header bytes, covering MP4 and WebM
export function detectVideoMimeType(bytes: Uint8Array): VideoMimeType | null {
  // MP4 has the ASCII word ftyp at bytes 4 to 7 of its first box
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
  ) {
    return "video/mp4";
  }

  // WebM and Matroska files start with the EBML magic bytes 1A 45 DF A3
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }

  return null;
}

// Block: Detects whether bytes are any allowed photo or video type, photo signatures first
export function detectMediaMimeType(bytes: Uint8Array): MediaMimeType | null {
  // Photo check runs first; the video signatures are only tried when no photo type matches
  return detectPhotoMimeType(bytes) ?? detectVideoMimeType(bytes);
}

// Block: Drops parameters such as codecs and lowercases a declared type for exact comparison
export function normalizeMediaMimeType(mimeType: string): string {
  // Keep the part before any semicolon, trimmed and lowercased, so comparisons are exact
  return mimeType.split(";")[0].trim().toLowerCase();
}

// Block: Full validation of an uploaded video or photo: non-empty, real type, size, and declared type
export function validateMedia(
  header: Uint8Array,
  declaredType: string,
  size: number,
): MediaMimeType {
  // Empty file means the picker returned nothing, so ask the user to choose one
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo or video to upload.");
  }

  // Decide the type from the bytes; the browser-declared type is checked only afterwards
  const detectedType = detectMediaMimeType(header);
  // Anything that is not a known photo or video signature is refused
  if (!detectedType) {
    throw new MediaUploadError(
      "Choose a PNG, JPEG, or WEBP photo, or an MP4 or WebM video.",
    );
  }

  // Pick the cap by kind: videos get the larger limit and photos the smaller one
  const maxBytes = detectedType.startsWith("video/")
    ? MAX_VIDEO_BYTES
    : MAX_PHOTO_BYTES;
  // Label the message as photo or video so the user knows which limit was hit
  const mediaLabel = detectedType.startsWith("video/") ? "video" : "photo";
  // Convert the byte cap to whole megabytes for the user-facing message
  const maxMegabytes = maxBytes / (1024 * 1024);
  // Reject files over the cap with status 413, which means the payload is too large
  if (size > maxBytes) {
    throw new MediaUploadError(
      `The ${mediaLabel} exceeds the ${maxMegabytes} MB limit.`,
      413,
    );
  }

  // The declared MIME type must agree with the bytes, so a renamed file is refused
  if (
    declaredType &&
    normalizeMediaMimeType(declaredType) !== detectedType
  ) {
    throw new MediaUploadError(
      "The declared file type does not match the media.",
    );
  }

  // Return the verified type so callers can store the media with the correct extension
  return detectedType;
}

// Block: Photo-only validation used by the photo path: size, real type, and declared type
export function validatePhoto(
  bytes: Uint8Array,
  declaredType: string,
  size: number,
): PhotoMimeType {
  // Detect the real type first, since the type check further down depends on it
  const detectedType = detectPhotoMimeType(bytes);
  // Empty files are rejected before any other check
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo to upload.");
  }
  // Photo size cap applied directly on this path, independent of the detected type
  if (size > MAX_PHOTO_BYTES) {
    throw new MediaUploadError("The photo exceeds the 10 MB limit.");
  }
  // Unknown bytes are not PNG, JPEG or WebP, so the file is refused
  if (!detectedType) {
    throw new MediaUploadError("The file must be a valid PNG, JPEG, or WEBP image.");
  }
  // Declared MIME type must match the detected one, catching renamed or mislabeled files
  if (
    declaredType &&
    normalizeMediaMimeType(declaredType) !== detectedType
  ) {
    throw new MediaUploadError("The declared file type does not match the image.");
  }
  // Return the verified photo type so callers know how to store it
  return detectedType;
}

// Block: Shape of one validated stored-file reference: storage path plus its display name
export type MediaReference = { mediaPath: string; photoName: string };

/**
 * Checks the stored-file references sent when saving a viewpoint. Each must be
 * in the user's own storage folder, and only photos can be combined. The first
 * reference is the cover. Returns null if anything is invalid.
 */
// Block: Validates client-sent storage references: owner-folder paths, photo-only sets, cover first
export function parseMediaReferences(
  references: unknown[],
  userId: string,
): MediaReference[] | null {
  // Reject empty lists and lists longer than the per-viewpoint photo limit
  if (references.length < 1 || references.length > MAX_PHOTOS_PER_VIEWPOINT) {
    return null;
  }
  // A single item may be a video; with several items only still photos are allowed
  const extensions = references.length > 1 ? "png|jpg|webp" : "png|jpg|webp|mp4|webm";
  // Filename must be a UUID with an allowed extension, or a UUID with the full-size webp suffix
  const fileName = new RegExp(`^[0-9a-f-]{36}(\\.(${extensions})|-full\\.webp)$`, "i");
  // Validated references are collected here in the order submitted
  const parsed: MediaReference[] = [];
  for (const reference of references) {
    // Read both fields; a missing entry becomes an empty object so the reads are safe
    const { mediaPath, photoName } = (reference ?? {}) as Record<string, unknown>;
    // Both fields must be strings, anything else is a malformed request
    if (typeof mediaPath !== "string" || typeof photoName !== "string") return null;
    // Storage path is owner folder plus file name; split it so each part can be checked
    const parts = mediaPath.split("/");
    // Refuse any path that is not exactly owner folder and file name, with no deeper nesting
    if (
      parts.length !== 2 ||
      // Folder must be the signed-in user's own id, so no one can attach another user's media
      parts[0] !== userId ||
      // File name must match the UUID pattern and an allowed extension
      !fileName.test(parts[1]) ||
      // Display name must contain text after trimming, not just whitespace
      !photoName.trim() ||
      // Cap the display name at 255 characters
      photoName.length > 255 ||
      // Reject the same storage path appearing twice in one save request
      parsed.some((other) => other.mediaPath === mediaPath)
    ) {
      return null;
    }
    // Store the trimmed name so the saved value has no stray whitespace
    parsed.push({ mediaPath, photoName: photoName.trim() });
  }
  // All references passed; return them in submitted order, where the first one is the cover
  return parsed;
}