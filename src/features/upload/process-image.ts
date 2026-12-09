
import sharp from "sharp";

export const THUMBNAIL_SIZE = 400;
export const FULL_IMAGE_SIZE = 1920;
export const IMAGE_CACHE_SECONDS = "31536000";

export type ProcessedImage = {
  thumbnail: Buffer;
  fullSize: Buffer;
  contentType: "image/webp";
};

export async function processImage(
  bytes: Uint8Array,
): Promise<ProcessedImage> {
  const image = sharp(bytes, {
    failOn: "warning",
    limitInputPixels: 40_000_000,
  }).rotate();

  const [thumbnail, fullSize] = await Promise.all([
    image
      .clone()
      .resize({
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 75 })
      .toBuffer(),

    image
      .clone()
      .resize({
        width: FULL_IMAGE_SIZE,
        height: FULL_IMAGE_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer(),
  ]);

  return {
    thumbnail,
    fullSize,
    contentType: "image/webp",
  };
}
