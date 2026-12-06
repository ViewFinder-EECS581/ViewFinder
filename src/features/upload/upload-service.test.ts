import { describe, expect, it } from "vitest";
import {
  ALLOWED_VIDEO_TYPES,
  ALLOWED_PHOTO_TYPES,
  MAX_VIDEO_BYTES,
  MAX_PHOTO_BYTES,
  MEDIA_ACCEPT,
  PHOTO_ACCEPT,
  MediaUploadError,
  detectMediaMimeType,
  detectPhotoMimeType,
  getFriendlyUploadError,
  validateMedia,
  validatePhoto,
} from "./upload-service";

describe("media upload validation", () => {
  it("accepts valid PNG, JPEG, and WEBP signatures", () => {
    expect(detectPhotoMimeType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectPhotoMimeType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectPhotoMimeType(Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]))).toBe("image/webp");
    expect(detectMediaMimeType(Uint8Array.from([
      0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ]))).toBe("video/mp4");
    expect(detectMediaMimeType(Uint8Array.from([
      0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x86, 0x81,
    ]))).toBe("video/webm");
  });

  it("rejects files with unsupported signatures", () => {
    expect(() => validateMedia(
      Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
      "application/pdf",
      4,
    )).toThrow("MP4 or WebM");
  });

  it("enforces separate photo and video size limits", () => {
    expect(() => validateMedia(
      Uint8Array.from([0xff, 0xd8, 0xff]),
      "image/jpeg",
      MAX_PHOTO_BYTES + 1,
    )).toThrow("10 MB");
    expect(() => validateMedia(
      Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
      "video/mp4",
      MAX_VIDEO_BYTES + 1,
    )).toThrow("50 MB");
  });

  it("rejects a declared type that differs from the media signature", () => {
    expect(() => validateMedia(
      Uint8Array.from([0xff, 0xd8, 0xff]),
      "image/png",
      3,
    )).toThrow(MediaUploadError);
  });

  it("normalizes codec parameters in browser-recorded video MIME types", () => {
    expect(validateMedia(
      Uint8Array.from([
        0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x86, 0x81,
      ]),
      "video/webm;codecs=vp8,opus",
      8,
    )).toBe("video/webm");
  });

  it("accepts a photo of exactly the maximum size", () => {
    expect(validatePhoto(
      Uint8Array.from([0xff, 0xd8, 0xff]),
      "image/jpeg",
      MAX_PHOTO_BYTES,
    )).toBe("image/jpeg");
  });

  it("rejects an empty file", () => {
    expect(() => validatePhoto(new Uint8Array(), "image/jpeg", 0)).toThrow("Choose a photo");
  });

  it("rejects GIFs by content even when the declared type looks allowed", () => {
    const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    expect(() => validatePhoto(gif, "image/gif", gif.length)).toThrow("valid PNG");
    expect(() => validatePhoto(gif, "image/png", gif.length)).toThrow("valid PNG");
  });

  it("builds the file-picker accept list from the allowed types", () => {
    expect(PHOTO_ACCEPT.split(",")).toEqual([...ALLOWED_PHOTO_TYPES]);
    expect(MEDIA_ACCEPT.split(",")).toEqual([
      ...ALLOWED_PHOTO_TYPES,
      ...ALLOWED_VIDEO_TYPES,
    ]);
  });

  it("detects MP4 and WebM containers", () => {
    const mp4 = Uint8Array.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    ]);
    const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x93]);

    expect(detectMediaMimeType(mp4)).toBe("video/mp4");
    expect(detectMediaMimeType(webm)).toBe("video/webm");
  });

  it("accepts video containers and normalizes codec parameters", () => {
    const mp4 = Uint8Array.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    ]);
    const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x93]);

    expect(validateMedia(mp4, "video/mp4;codecs=avc1", mp4.length)).toBe("video/mp4");
    expect(validateMedia(webm, "video/webm;codecs=vp9", webm.length)).toBe("video/webm");
  });

  it("rejects video signature and declared MIME mismatches", () => {
    const mp4 = Uint8Array.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    ]);

    expect(() => validateMedia(mp4, "video/webm", mp4.length)).toThrow(
      "declared file type",
    );
    expect(() => validateMedia(mp4, "video/mp4", MAX_VIDEO_BYTES + 1)).toThrow(
      "50 MB",
    );
  });

  it("accepts a video at the 50 MB limit", () => {
    const webm = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]);
    expect(validateMedia(webm, "video/webm", MAX_VIDEO_BYTES)).toBe("video/webm");
  });

  it("shows a friendly message for upload network failures", () => {
    expect(getFriendlyUploadError(new TypeError("Failed to fetch"))).toBe(
      "We couldn't reach media storage. Check your connection and try again.",
    );
  });
});
