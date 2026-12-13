
import { describe, expect, it } from "vitest";
import {
  getThumbnailPath,
  getThumbnailUrl,
  getMediaPaths,
  isValidMediaPath,
} from "./media-paths";

const userId = "user-123";
const uuid = "12345678-1234-1234-1234-123456789abc";

const fullPath = `${userId}/${uuid}-full.webp`;
const thumbPath = `${userId}/${uuid}-thumb.webp`;
const legacyPath = `${userId}/${uuid}.webp`;
const videoPath = `${userId}/${uuid}.mp4`;

describe("media paths", () => {
  it("derives the thumbnail path", () => {
    expect(getThumbnailPath(fullPath)).toBe(thumbPath);
  });

  it("does not assume legacy photos have thumbnails", () => {
    expect(getThumbnailPath(legacyPath)).toBeUndefined();
  });

  it("does not generate thumbnails for videos", () => {
    expect(getThumbnailPath(videoPath)).toBeUndefined();
  });

  it("derives the thumbnail URL", () => {
    const base = "https://example.com/storage/";

    expect(getThumbnailUrl(base + fullPath)).toBe(
      base + thumbPath,
    );
  });

  it("preserves URL query parameters", () => {
    const base = "https://example.com/storage/";

    expect(
      getThumbnailUrl(base + fullPath + "?version=1"),
    ).toBe(base + thumbPath + "?version=1");
  });

  it("handles invalid URLs", () => {
    expect(getThumbnailUrl("invalid")).toBeUndefined();
  });

  it("returns both optimized paths for cleanup", () => {
    expect(getMediaPaths(fullPath)).toEqual([
      fullPath,
      thumbPath,
    ]);
  });

  it("returns only the original path for legacy media", () => {
    expect(getMediaPaths(legacyPath)).toEqual([legacyPath]);
    expect(getMediaPaths(videoPath)).toEqual([videoPath]);
  });

  it("accepts optimized full-size media paths", () => {
    expect(isValidMediaPath(fullPath, userId)).toBe(true);
  });

  it("accepts legacy media paths", () => {
    expect(isValidMediaPath(legacyPath, userId)).toBe(true);
    expect(isValidMediaPath(videoPath, userId)).toBe(true);
  });

  it("rejects thumbnails as primary media", () => {
    expect(isValidMediaPath(thumbPath, userId)).toBe(false);
  });

  it("rejects media owned by another user", () => {
    expect(isValidMediaPath(fullPath, "other-user")).toBe(false);
  });

  it("rejects malformed paths", () => {
    expect(
      isValidMediaPath(`${userId}/../${uuid}.webp`, userId),
    ).toBe(false);
  });
});