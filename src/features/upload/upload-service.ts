export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const ALLOWED_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;

// File-picker hints only; validateMedia() is the real check on client and server.
export const PHOTO_ACCEPT = ALLOWED_PHOTO_TYPES.join(",");
export const MEDIA_ACCEPT = [...ALLOWED_PHOTO_TYPES, ...ALLOWED_VIDEO_TYPES].join(",");

export type PhotoMimeType = (typeof ALLOWED_PHOTO_TYPES)[number];
export type VideoMimeType = (typeof ALLOWED_VIDEO_TYPES)[number];
export type MediaMimeType = PhotoMimeType | VideoMimeType;

export type PhotoUploadResult = {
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
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") {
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

export function normalizeMediaMimeType(type: string): MediaMimeType | null {
  const mimeType = type.toLowerCase().split(";", 1)[0].trim();
  return [...ALLOWED_PHOTO_TYPES, ...ALLOWED_VIDEO_TYPES].find(
    (allowedType) => allowedType === mimeType,
  ) ?? null;
}

export function validatePhoto(
  bytes: Uint8Array,
  declaredType: string,
  size: number,
): PhotoMimeType {
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo to upload.");
  }
  if (size > MAX_PHOTO_BYTES) {
    throw new MediaUploadError("The photo exceeds the 10 MB limit.");
  }

  const detectedType = detectPhotoMimeType(bytes);
  if (!detectedType) {
    throw new MediaUploadError("The file must be a valid PNG, JPEG, or WEBP image.");
  }

  if (declaredType && declaredType !== detectedType) {
    throw new MediaUploadError("The declared file type does not match the image.");
  }

  return detectedType;
}

export function validateMedia(
  bytes: Uint8Array,
  declaredType: string,
  size: number,
): MediaMimeType {
  if (size <= 0) {
    throw new MediaUploadError("Choose a photo or video to upload.");
  }

  const detectedType = detectMediaMimeType(bytes);
  if (!detectedType) {
    throw new MediaUploadError(
      "Choose a valid PNG, JPEG, WEBP, MP4, or WebM file.",
    );
  }

  const normalizedDeclaredType = normalizeMediaMimeType(declaredType);
  if (declaredType && normalizedDeclaredType !== detectedType) {
    throw new MediaUploadError("The declared file type does not match the media.");
  }

  const maximumSize = detectedType.startsWith("video/")
    ? MAX_VIDEO_BYTES
    : MAX_PHOTO_BYTES;
  if (size > maximumSize) {
    throw new MediaUploadError(
      detectedType.startsWith("video/")
        ? "The video exceeds the 50 MB limit."
        : "The photo exceeds the 10 MB limit.",
    );
  }

  return detectedType;
}
