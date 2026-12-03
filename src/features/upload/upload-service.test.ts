import { describe, expect, it } from "vitest";
import {
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  MediaUploadError,
  detectMediaMimeType,
  getFriendlyUploadError,
  validateMedia,
} from "./upload-service";

describe("media upload validation", () => {
  it("accepts valid PNG, JPEG, WEBP, MP4, and WebM signatures", () => {
    expect(detectMediaMimeType(Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]))).toBe("image/png");
    expect(detectMediaMimeType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectMediaMimeType(Uint8Array.from([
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

  it("shows a friendly message for upload network failures", () => {
    expect(getFriendlyUploadError(new TypeError("Failed to fetch"))).toBe(
      "We couldn't reach media storage. Check your connection and try again.",
    );
  });
});
