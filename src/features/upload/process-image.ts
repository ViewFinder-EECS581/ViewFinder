/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/process-image.ts
 * Description: Turns an uploaded image into a thumbnail and a full-size WebP, correcting its rotation and refusing corrupt or oversized input.
 * Inputs: Raw bytes of an uploaded image.
 * Outputs: Returns the thumbnail and full-size WebP buffers and their content type.
 * Author: Aayush Gajakas
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), sharp documentation
 * Creation date: 2026-12-09
 */


// Imports sharp, the image library that decodes, resizes and converts the photo.
import sharp from "sharp";

// Block: size limits for the two outputs; the thumbnail fits inside a 400 pixel box.
export const THUMBNAIL_SIZE = 400;
// The full-size image fits inside a 1920 pixel box.
export const FULL_IMAGE_SIZE = 1920;
// Cache lifetime of one year in seconds, kept as a string for the response header.
export const IMAGE_CACHE_SECONDS = "31536000";

// Block: the two WebP buffers returned from processing, plus their content type.
export type ProcessedImage = {
  // Small image bytes for lists and cards.
  thumbnail: Buffer;
  // Larger image bytes for the detail view.
  fullSize: Buffer;
  // Always WebP, the format both outputs are written in.
  contentType: "image/webp";
};

// Block: resizes an upload into a thumbnail and a full-size WebP, applying its rotation.
export async function processImage(
  bytes: Uint8Array,
// Raw bytes of the uploaded image.
): Promise<ProcessedImage> {
  // Opens the image with strict failure settings.
  const image = sharp(bytes, {
    // Stops on any decoder warning, so corrupt files are rejected instead of silently repaired.
    failOn: "warning",
    // Refuses images over 40 million pixels to prevent running out of memory.
    limitInputPixels: 40_000_000,
  // Applies the EXIF rotation so the output is upright; the output drops other metadata, GPS included.
  }).rotate();

  // Runs both resizes in parallel from the same decoded source.
  const [thumbnail, fullSize] = await Promise.all([
    // Clone lets each output start from the rotated input without decoding the photo again.
    image
      .clone()
      // Fits the thumbnail inside 400 by 400 and never enlarges a smaller image.
      .resize({
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      // Lower quality keeps the thumbnail small.
      .webp({ quality: 75 })
      .toBuffer(),

    // Block: full-size output, the same resize with a larger box and higher quality.
    image
      .clone()
      // Fits the full-size image inside 1920 pixels and never enlarges it.
      .resize({
        width: FULL_IMAGE_SIZE,
        height: FULL_IMAGE_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      // Higher quality for the detail view.
      .webp({ quality: 85 })
      .toBuffer(),
  ]);

  // Returns both buffers together with the content type.
  return {
    thumbnail,
    fullSize,
    contentType: "image/webp",
  };
}
