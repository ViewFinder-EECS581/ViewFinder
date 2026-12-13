
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { processImage } from "./process-image";

async function createImage(width: number, height: number) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: "#336699",
    },
  })
    .jpeg()
    .toBuffer();
}

describe("processImage", () => {
  it("generates thumbnail and full-size WebP images", async () => {
    const original = await createImage(4000, 3000);
    const result = await processImage(original);

    const thumbnail = await sharp(result.thumbnail).metadata();
    const fullSize = await sharp(result.fullSize).metadata();

    expect(thumbnail.format).toBe("webp");
    expect(thumbnail.width).toBe(400);
    expect(thumbnail.height).toBe(300);

    expect(fullSize.format).toBe("webp");
    expect(fullSize.width).toBe(1920);
    expect(fullSize.height).toBe(1440);

    expect(result.contentType).toBe("image/webp");
  });

  it("preserves portrait aspect ratio", async () => {
    const original = await createImage(3000, 4000);
    const result = await processImage(original);

    const thumbnail = await sharp(result.thumbnail).metadata();
    const fullSize = await sharp(result.fullSize).metadata();

    expect(thumbnail.width).toBe(300);
    expect(thumbnail.height).toBe(400);

    expect(fullSize.width).toBe(1440);
    expect(fullSize.height).toBe(1920);
  });

  it("does not upscale small images", async () => {
    const original = await createImage(200, 100);
    const result = await processImage(original);

    for (const bytes of [result.thumbnail, result.fullSize]) {
      const metadata = await sharp(bytes).metadata();

      expect(metadata.width).toBe(200);
      expect(metadata.height).toBe(100);
    }
  });

  it.each(["png", "jpeg", "webp"] as const)(
    "supports %s input",
    async (format) => {
      const original = await sharp({
        create: {
          width: 800,
          height: 600,
          channels: 3,
          background: "#336699",
        },
      })
        .toFormat(format)
        .toBuffer();

      const result = await processImage(original);

      expect(
        (await sharp(result.thumbnail).metadata()).format,
      ).toBe("webp");

      expect(
        (await sharp(result.fullSize).metadata()).format,
      ).toBe("webp");
    },
  );

  it("applies orientation and removes EXIF metadata", async () => {
    const original = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: "#336699",
      },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const result = await processImage(original);

    for (const bytes of [result.thumbnail, result.fullSize]) {
      const metadata = await sharp(bytes).metadata();

      expect(metadata.exif).toBeUndefined();
      expect(metadata.orientation).toBeUndefined();
      expect(metadata.height!).toBeGreaterThan(metadata.width!);
    }
  });

  it("rejects corrupted images", async () => {
    await expect(
      processImage(Buffer.from("invalid image")),
    ).rejects.toThrow();
  });
});
