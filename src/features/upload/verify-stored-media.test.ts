import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { makeJpeg, makeWebp } from "./exif-fixtures";
import { processImage } from "./process-image";
import { stripImageMetadata } from "./strip-metadata";
import { MAX_PHOTO_BYTES } from "./upload-service";
import { verifyStoredMedia } from "./verify-stored-media";

const id = "00000000-0000-4000-8000-000000000000";

function fakeStorage(
  files: Record<string, { bytes: Uint8Array; type: string }>,
  missingStatus = 400,
) {
  return {
    async download(path: string) {
      const file = files[path];
      return file
        ? { data: new Blob([file.bytes as BlobPart], { type: file.type }), error: null }
        : { data: null, error: { status: missingStatus } };
    },
  };
}

async function verify(path: string, bytes: Uint8Array, type: string) {
  return verifyStoredMedia(fakeStorage({ [path]: { bytes, type } }), [path]);
}

describe("verifyStoredMedia", () => {
  it("rejects a WebP that still carries EXIF metadata and accepts it stripped", async () => {
    const withExif = makeWebp();
    const stripped = await stripImageMetadata(withExif, "image/webp");
    expect(await verify(`u/${id}-full.webp`, withExif, "image/webp")).toBe(false);
    expect(await verify(`u/${id}-full.webp`, stripped, "image/webp")).toBe(true);
  });

  it("rejects JPEG and PNG, which /api/upload never stores", async () => {
    const withExif = makeJpeg({ latitude: 38.9, longitude: -95.2 });
    const stripped = await stripImageMetadata(withExif, "image/jpeg");
    expect(await verify(`u/${id}.jpg`, withExif, "image/jpeg")).toBe(false);
    expect(await verify(`u/${id}.jpg`, stripped, "image/jpeg")).toBe(false);
  });

  it("accepts the derivatives produced by /api/upload", async () => {
    const source = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "#336699" },
    })
      .jpeg()
      .toBuffer();
    const { fullSize, thumbnail } = await processImage(source);
    const storage = fakeStorage({
      [`u/${id}-full.webp`]: { bytes: fullSize, type: "image/webp" },
      [`u/${id}-thumb.webp`]: { bytes: thumbnail, type: "image/webp" },
    });
    expect(
      await verifyStoredMedia(storage, [`u/${id}-full.webp`, `u/${id}-thumb.webp`]),
    ).toBe(true);
  });

  it("rejects oversized photos, mismatched types and non-media", async () => {
    const stripped = await stripImageMetadata(makeWebp(), "image/webp");
    const oversized = new Uint8Array(MAX_PHOTO_BYTES + 1);
    oversized.set(stripped);
    expect(await verify(`u/${id}-full.webp`, oversized, "image/webp")).toBe(false);
    expect(await verify(`u/${id}-full.webp`, stripped, "text/html")).toBe(false);
    expect(await verify(`u/${id}.mp4`, stripped, "image/webp")).toBe(false);
    expect(await verify(`u/${id}-full.webp`, new TextEncoder().encode("<html>"), "image/webp")).toBe(
      false,
    );
  });

  it("checks videos by magic bytes and size only", async () => {
    const mp4 = Uint8Array.from([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypmp42"), 0, 0, 0, 0]);
    expect(await verify(`u/${id}.mp4`, mp4, "video/mp4")).toBe(true);
    expect(await verify(`u/${id}.webm`, mp4, "video/mp4")).toBe(false);
  });

  it("treats a missing object as invalid", async () => {
    expect(await verifyStoredMedia(fakeStorage({}, 400), [`u/${id}-thumb.webp`])).toBe(false);
    expect(await verifyStoredMedia(fakeStorage({}, 404), [`u/${id}-thumb.webp`])).toBe(false);
  });

  it("throws on other download errors", async () => {
    await expect(
      verifyStoredMedia(fakeStorage({}, 500), [`u/${id}-full.webp`]),
    ).rejects.toBeDefined();
  });
});
