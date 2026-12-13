import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { makeJpeg, makePng } from "./exif-fixtures";
import { processImage } from "./process-image";
import { stripImageMetadata } from "./strip-metadata";
import { MAX_PHOTO_BYTES } from "./upload-service";
import { verifyStoredMedia } from "./verify-stored-media";

const id = "00000000-0000-4000-8000-000000000000";

function fakeStorage(files: Record<string, { bytes: Uint8Array; type: string }>) {
  return {
    async download(path: string) {
      const file = files[path];
      return file
        ? { data: new Blob([file.bytes as BlobPart], { type: file.type }), error: null }
        : { data: null, error: new Error("Object not found") };
    },
  };
}

async function verify(path: string, bytes: Uint8Array, type: string) {
  return verifyStoredMedia(fakeStorage({ [path]: { bytes, type } }), [path]);
}

describe("verifyStoredMedia", () => {
  const withExif = makeJpeg({ latitude: 38.9, longitude: -95.2 });

  it("rejects a JPEG that still carries EXIF metadata", async () => {
    expect(await verify(`u/${id}.jpg`, withExif, "image/jpeg")).toBe(false);
  });

  it("accepts the same JPEG once stripped", async () => {
    const stripped = await stripImageMetadata(withExif, "image/jpeg");
    expect(await verify(`u/${id}.jpg`, stripped, "image/jpeg")).toBe(true);
  });

  it("rejects a PNG with metadata and accepts one without", async () => {
    expect(await verify(`u/${id}.png`, makePng({ withMetadata: true }), "image/png")).toBe(false);
    expect(await verify(`u/${id}.png`, makePng({ withMetadata: false }), "image/png")).toBe(true);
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
    const stripped = await stripImageMetadata(withExif, "image/jpeg");
    const oversized = new Uint8Array(MAX_PHOTO_BYTES + 1);
    oversized.set(stripped);
    expect(await verify(`u/${id}.jpg`, oversized, "image/jpeg")).toBe(false);
    expect(await verify(`u/${id}.png`, stripped, "image/jpeg")).toBe(false);
    expect(await verify(`u/${id}.jpg`, stripped, "text/html")).toBe(false);
    expect(await verify(`u/${id}.jpg`, new TextEncoder().encode("<html>"), "image/jpeg")).toBe(
      false,
    );
  });

  it("checks videos by magic bytes and size only", async () => {
    const mp4 = Uint8Array.from([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypmp42"), 0, 0, 0, 0]);
    expect(await verify(`u/${id}.mp4`, mp4, "video/mp4")).toBe(true);
    expect(await verify(`u/${id}.webm`, mp4, "video/mp4")).toBe(false);
  });

  it("throws when the object cannot be downloaded", async () => {
    await expect(verifyStoredMedia(fakeStorage({}), [`u/${id}.jpg`])).rejects.toThrow();
  });
});
