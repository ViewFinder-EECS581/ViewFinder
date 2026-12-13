export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 10;
export const MAX_PHOTOS_PER_VIEWPOINT = 10;

export const ALLOWED_PHOTO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export const ALLOWED_MEDIA_TYPES = [
  ...ALLOWED_PHOTO_TYPES,
  ...ALLOWED_VIDEO_TYPES,
] as const;
export const PHOTO_ACCEPT = ALLOWED_PHOTO_TYPES.join(",");
export const MEDIA_ACCEPT = ALLOWED_MEDIA_TYPES.join(",");

export type PhotoMimeType = (typeof ALLOWED_PHOTO_TYPES)[number];
export type VideoMimeType = (typeof ALLOWED_VIDEO_TYPES)[number];
export type MediaMimeType = (typeof ALLOWED_MEDIA_TYPES)[number];

export type MediaUploadResult = {
  path: string;
  publicUrl: string;
};

export class MediaUploadError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export { MediaUploadError as PhotoUploadError };

export function getFriendlyUploadError(error: unknown): string {
  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      /failed to fetch|network|load failed/i.test(error.message))
  ) {
    return "We couldn't reach media storage. Check your connection and try again.";
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "The upload failed. Nothing was saved.";
}

export function detectPhotoMimeType(bytes: Uint8Array): PhotoMimeType | null {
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

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function detectVideoMimeType(bytes: Uint8Array): VideoMimeType | null {
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
  ) {
    return "video/mp4";
  }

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

export function detectMediaMimeType(bytes: Uint8Array): MediaMimeType | null {
  return detectPhotoMimeType(bytes) ?? detectVideoMimeType(bytes);
}

export function normalizeMediaMimeType(mimeType: string): string {
  return mimeType.split(";")[0].trim().toLowerCase();
}

export function validateMedia(
  header: Uint8Array,
  declaredType: string,
  size: number,
): MediaMimeType {
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo or video to upload.");
  }

  const detectedType = detectMediaMimeType(header);
  if (!detectedType) {
    throw new MediaUploadError(
      "Choose a PNG, JPEG, or WEBP photo, or an MP4 or WebM video.",
    );
  }

  const maxBytes = detectedType.startsWith("video/")
    ? MAX_VIDEO_BYTES
    : MAX_PHOTO_BYTES;
  const mediaLabel = detectedType.startsWith("video/") ? "video" : "photo";
  const maxMegabytes = maxBytes / (1024 * 1024);
  if (size > maxBytes) {
    throw new MediaUploadError(
      `The ${mediaLabel} exceeds the ${maxMegabytes} MB limit.`,
      413,
    );
  }

  if (
    declaredType &&
    normalizeMediaMimeType(declaredType) !== detectedType
  ) {
    throw new MediaUploadError(
      "The declared file type does not match the media.",
    );
  }

  return detectedType;
}

export function validatePhoto(
  bytes: Uint8Array,
  declaredType: string,
  size: number,
): PhotoMimeType {
  const detectedType = detectPhotoMimeType(bytes);
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo to upload.");
  }
  if (size > MAX_PHOTO_BYTES) {
    throw new MediaUploadError("The photo exceeds the 10 MB limit.");
  }
  if (!detectedType) {
    throw new MediaUploadError("The file must be a valid PNG, JPEG, or WEBP image.");
  }
  if (
    declaredType &&
    normalizeMediaMimeType(declaredType) !== detectedType
  ) {
    throw new MediaUploadError("The declared file type does not match the image.");
  }
  return detectedType;
}

export type MediaReference = { mediaPath: string; photoName: string };

/**
 * Checks the stored-file references sent when saving a viewpoint. Each must be
 * in the user's own storage folder, and only photos can be combined. The first
 * reference is the cover. Returns null if anything is invalid.
 */
export function parseMediaReferences(
  references: unknown[],
  userId: string,
): MediaReference[] | null {
  if (references.length < 1 || references.length > MAX_PHOTOS_PER_VIEWPOINT) {
    return null;
  }
  const extensions = references.length > 1 ? "png|jpg|webp" : "png|jpg|webp|mp4|webm";
  const fileName = new RegExp(`^[0-9a-f-]{36}(\\.(${extensions})|-full\\.webp)$`, "i");
  const parsed: MediaReference[] = [];
  for (const reference of references) {
    const { mediaPath, photoName } = (reference ?? {}) as Record<string, unknown>;
    if (typeof mediaPath !== "string" || typeof photoName !== "string") return null;
    const parts = mediaPath.split("/");
    if (
      parts.length !== 2 ||
      parts[0] !== userId ||
      !fileName.test(parts[1]) ||
      !photoName.trim() ||
      photoName.length > 255 ||
      parsed.some((other) => other.mediaPath === mediaPath)
    ) {
      return null;
    }
    parsed.push({ mediaPath, photoName: photoName.trim() });
  }
  return parsed;
}