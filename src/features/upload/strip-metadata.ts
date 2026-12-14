/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/strip-metadata.ts
 * Description: Strips privacy-sensitive metadata (EXIF GPS, XMP, IPTC, text chunks) from PNG, JPEG and WebP bytes by rewriting only the container. JPEG keeps a minimal Orientation block.
 * Inputs: bytes (Uint8Array of the image file) and type (PhotoMimeType); for JPEG the orientation is read from the EXIF data.
 * Outputs: Returns a new Uint8Array with the metadata removed; throws PhotoUploadError on malformed input.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), exifr documentation
 * Creation date: 2026-11-22
 */

import { orientation as readOrientation } from "exifr";
import { PhotoUploadError, type PhotoMimeType } from "./upload-service";

/**
 * Removes embedded metadata (EXIF, XMP, IPTC, text comments) from an image so
 * that stored and public copies never carry the photographer's GPS location.
 *
 * This only rewrites the container: the compressed pixel data is copied
 * byte-for-byte, so there is no re-encoding and no quality loss.
 *
 * JPEG photos keep a minimal EXIF block holding only the Orientation tag.
 * Phones record "rotate me" there rather than rotating the pixels, so without
 * it portrait photos would display sideways.
 */
// Block: Entry point that dispatches to the JPEG, PNG or WebP stripper by detected MIME type
export async function stripImageMetadata(
  bytes: Uint8Array,
  type: PhotoMimeType,
): Promise<Uint8Array> {
  // Any parse failure below is rethrown as a friendly upload error instead of a raw exception
  try {
    // JPEG first reads the Orientation value, since the rebuilt EXIF block must carry it forward
    if (type === "image/jpeg") {
      // Strip JPEG segments, keeping only a minimal Orientation block so portrait photos stay upright
      return stripJpeg(bytes, await readJpegOrientation(bytes));
    }
    // PNG and WebP have no orientation block to keep, so their chunks are filtered directly
    if (type === "image/png") return stripPng(bytes);
    // Anything that is not JPEG or PNG must be WebP, the only other allowed photo type
    return stripWebp(bytes);
  } catch (error) {
    // Our own upload errors pass through unchanged so their friendly messages reach the user
    if (error instanceof PhotoUploadError) throw error;
    // Any other failure, such as a truncated or corrupt file, becomes a generic malformed error
    throw malformed();
  }
}

// Block: Builds the user-facing error for files whose container structure cannot be parsed
function malformed(): PhotoUploadError {
  // Message is generic on purpose so no parser details leak to the user
  return new PhotoUploadError("The photo could not be processed. Try a different image.");
}

// Block: Joins byte arrays into one buffer, copying each part in order without re-encoding
function concat(parts: Uint8Array[]): Uint8Array {
  // Size the output once from the sum of part lengths so no reallocation is needed
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  // Running write position in the output buffer
  let offset = 0;
  // Copy each part back to back in the order they were collected
  for (const part of parts) {
    // Place this part's bytes at the current offset
    out.set(part, offset);
    // Advance the offset past the part just written
    offset += part.length;
  }
  // Return the single joined buffer as the stripped file
  return out;
}

// Block: Reads a byte range as ASCII text, used to compare chunk and segment type names
function ascii(bytes: Uint8Array, start: number, end: number): string {
  // Decode the bytes as characters; the short tags checked here are safe to spread into one call
  return String.fromCharCode(...bytes.subarray(start, end));
}

// Block: Reads the EXIF Orientation value from a JPEG, or undefined when absent or unreadable
async function readJpegOrientation(bytes: Uint8Array): Promise<number | undefined> {
  // Any exifr failure is treated as no orientation so one bad tag does not block the whole upload
  try {
    // Ask exifr for the Orientation value only; it resolves to a number when the tag exists
    const value = await readOrientation(bytes);
    // Only values 2 to 8 need a rebuilt tag; 1 is upright and is dropped with the rest of the EXIF
    return typeof value === "number" && value >= 2 && value <= 8 ? value : undefined;
  // A read failure just means there is no orientation to preserve, not an error to surface
  } catch {
    // Continue without orientation; the stripped file still loads, only unrotated
    return undefined;
  }
}

/** An APP1 segment whose only EXIF tag is Orientation (big-endian TIFF). */
// Block: Builds the fixed-size APP1 EXIF segment holding only the Orientation tag
export function buildOrientationSegment(orientation: number): Uint8Array {
  // Return the 36 byte segment; only the orientation byte changes between photos
  return Uint8Array.from([
    0xff, 0xe1, 0x00, 0x22, // APP1 marker, length 34
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // "MM", 42, IFD0 at offset 8
    0x00, 0x01, // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, // tag 0x0112, SHORT, count 1
    0x00, orientation, 0x00, 0x00, // value
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ]);
}

// Block: Checks whether an APP1 payload begins with the Exif identifier, so XMP is not mistaken
function isExifSegment(bytes: Uint8Array, payloadStart: number): boolean {
  // Compare the six identifier bytes; XMP APP1 segments start with a different string
  return ascii(bytes, payloadStart, payloadStart + 6) === "Exif\0\0";
}

// Block: Rebuilds a JPEG keeping safe segments and swapping EXIF for a minimal orientation block
function stripJpeg(bytes: Uint8Array, orientation: number | undefined): Uint8Array {
  // Reject input that does not start with the JPEG start-of-image marker FF D8
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw malformed();

  // Start the output with the two-byte SOI marker so the rebuilt file keeps its JPEG header
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  // Tracks whether the single orientation block has been written, so only one is ever added
  let orientationWritten = false;
  // Read position in the input, starting just after the SOI marker
  let i = 2;

  // Walk the segment list one marker at a time until the scan data or end of file
  while (i < bytes.length) {
    // Every segment must start with an FF byte; anything else means the structure is corrupt
    if (bytes[i] !== 0xff) throw malformed();
    // Skip any 0xFF fill bytes before the marker code.
    while (i + 1 < bytes.length && bytes[i + 1] === 0xff) i++;
    // A marker code must follow the FF byte, so running out of data here means truncation
    if (i + 1 >= bytes.length) throw malformed();
    // The byte after FF is the marker code that identifies the segment type
    const marker = bytes[i + 1];

    // EOI marker ends the image: keep it so the file stays a complete JPEG, then stop
    if (marker === 0xd9) {
      parts.push(bytes.subarray(i));
      break;
    }
    // SOS marker starts the compressed scan data, which is never modified
    if (marker === 0xda) {
      // Start of scan: the rest of the file is image data. Copy it untouched.
      parts.push(bytes.subarray(i));
      break;
    }
    // RST markers and the stray 0x01 byte have no length field, so only two bytes are copied
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(bytes.subarray(i, i + 2));
      i += 2;
      continue;
    }

    // Need at least four bytes, marker and length, before reading this segment's length
    if (i + 4 > bytes.length) throw malformed();
    // Segment length is big-endian and counts itself but not the marker bytes
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    // Segment ends after its marker plus the length field, which covers the payload
    const end = i + 2 + length;
    // A length under 2 cannot even hold itself, and an end past the file means truncation
    if (length < 2 || end > bytes.length) throw malformed();

    // APP1 holds EXIF and XMP, APP13 holds Photoshop/IPTC, COM is free text.
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    // Segments that are not being dropped are kept as they are
    if (!drop) {
      // Copy the kept segment with its marker and length, unchanged
      parts.push(bytes.subarray(i, end));
    // Dropped segments: APP1, APP13 and COM are skipped, with APP1 EXIF replaced below if needed
    } else if (
      marker === 0xe1 &&
      !orientationWritten &&
      // Only the first EXIF block gets a replacement, and only when orientation was readable
      orientation &&
      // Payload must begin with Exif, so XMP APP1 blocks are not mistaken for EXIF
      isExifSegment(bytes, i + 4)
    ) {
      // Put the minimal orientation block in place of the dropped EXIF segment
      parts.push(buildOrientationSegment(orientation));
      // Record that the orientation block exists so a second one is never written
      orientationWritten = true;
    }
    // Jump past the current segment to the next marker
    i = end;
  }

  // Join all kept parts into the final rebuilt JPEG
  return concat(parts);
}

// Block: PNG chunk types holding EXIF or text metadata; every other chunk is copied
const PNG_DROPPED_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt"]);

// Block: Rebuilds a PNG keeping every chunk except eXIf and text chunks, which hold location and text
function stripPng(bytes: Uint8Array): Uint8Array {
  // DataView reads the big-endian chunk lengths, bound to this buffer's exact byte window
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Start with the eight-byte PNG signature, which is always copied unchanged
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  // Position of the next chunk, just after the signature
  let i = 8;

  // Each chunk needs twelve bytes of framing (length, type, CRC), so stop when fewer remain
  while (i + 12 <= bytes.length) {
    // Chunk data length is a big-endian 32-bit value that excludes the framing bytes
    const length = view.getUint32(i);
    // Chunk ends after its type, data and CRC, which is twelve bytes of framing plus the data
    const end = i + 12 + length;
    // A declared length past the end of the file means the PNG is truncated
    if (end > bytes.length) throw malformed();

    // Read the four-character chunk type name such as IHDR, IDAT or tEXt
    const chunkType = ascii(bytes, i + 4, i + 8);
    // Copy the chunk unless it is a metadata chunk, so image data stays byte for byte
    if (!PNG_DROPPED_CHUNKS.has(chunkType)) parts.push(bytes.subarray(i, end));
    // Advance to the boundary of the next chunk
    i = end;
    // IEND is the last chunk, so stop here and ignore any trailing bytes
    if (chunkType === "IEND") break;
  }

  // Join the kept chunks into the stripped PNG
  return concat(parts);
}

// Block: WebP chunk names that hold EXIF and XMP metadata; these are dropped
const WEBP_DROPPED_CHUNKS = new Set(["EXIF", "XMP "]);
// Block: VP8X flag bits announcing EXIF and XMP chunks; cleared when those chunks are removed
const WEBP_VP8X_EXIF_FLAG = 0x08;
// Bit 3 of the VP8X flags byte announces an EXIF chunk
const WEBP_VP8X_XMP_FLAG = 0x04;

// Block: Rebuilds a WebP without its EXIF and XMP chunks, then fixes the RIFF size and VP8X flags
function stripWebp(bytes: Uint8Array): Uint8Array {
  // DataView reads the little-endian RIFF and chunk sizes that WebP uses
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // RIFF size counts everything after its own header; clamp it to the real file length
  const declaredEnd = Math.min(bytes.length, view.getUint32(4, true) + 8);
  // Start with the 12-byte RIFF header (RIFF, size, WEBP), copied as a new buffer
  const parts: Uint8Array[] = [bytes.slice(0, 12)];
  // Position of the first chunk, right after the RIFF header
  let i = 12;

  // Stop at the declared RIFF end, so bytes after the image data are not copied
  while (i + 8 <= declaredEnd) {
    // Chunk payload size is little-endian and excludes the eight-byte chunk header
    const size = view.getUint32(i + 4, true);
    // Chunks are padded to an even length, so an odd payload is followed by one padding byte
    const end = i + 8 + size + (size & 1); // chunks are padded to even length
    // A chunk running past the end of the file means the WebP is truncated or corrupt
    if (end > bytes.length) throw malformed();

    // Read the four-character chunk name such as VP8, VP8L, ALPH or EXIF
    const chunkType = ascii(bytes, i, i + 4);
    // Keep every chunk except EXIF and XMP, which hold the photographer's location
    if (!WEBP_DROPPED_CHUNKS.has(chunkType)) {
      // Copy the kept chunk, header and padding included, so it can be edited separately
      const chunk = bytes.slice(i, end);
      // VP8X holds the feature flags; only that chunk needs its EXIF and XMP bits cleared
      if (chunkType === "VP8X" && size >= 1) {
        // Tell decoders there is no longer any EXIF or XMP chunk.
        // Clear the EXIF and XMP flag bits so decoders do not look for chunks that were removed
        chunk[8] &= ~(WEBP_VP8X_EXIF_FLAG | WEBP_VP8X_XMP_FLAG);
      }
      // Keep the chunk as a whole part of the output
      parts.push(chunk);
    }
    // Move on to the next chunk boundary
    i = end;
  }

  // Join the kept chunks into one new WebP body
  const out = concat(parts);
  // Write the new RIFF size: total length minus the eight-byte RIFF header, little-endian
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  // Return the rebuilt WebP, now shorter and with its header matching the new length
  return out;
}