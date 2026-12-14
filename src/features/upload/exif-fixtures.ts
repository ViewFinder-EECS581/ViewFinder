/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/exif-fixtures.ts
 * Description: Test helper that builds tiny fake JPEG, PNG and WebP files with real EXIF, GPS and XMP structures so metadata code can be tested.
 * Inputs: Optional GPS coordinates, date, orientation, and extra XMP or comment text for the JPEG builder.
 * Outputs: Returns Uint8Array file bytes for JPEG, PNG and WebP, and a helper that searches bytes for a string.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-22
 */

/**
 * Builds tiny image files with real EXIF/metadata structures for tests.
 * The "image data" is fake (it only needs to be recognisable bytes), because
 * the code under test only reads and rewrites the container around it.
 */

// Block: options for the fake photo generator; every field is optional.
export type FixtureOptions = {
    // Latitude in decimal degrees to write into the GPS tags.
    latitude?: number;
    // Longitude in decimal degrees to write into the GPS tags.
    longitude?: number;
    /** EXIF format, e.g. "2024:06:03 16:12:09". */
    dateTime?: string;
    // EXIF orientation value from 1 to 8, written to the orientation tag.
    orientation?: number;
  };
  
  // Block: three fake image bytes used as the picture data in every generated file.
  export const SCAN_DATA = [0x12, 0x34, 0x56];
  
  // Block: byte helpers that write numbers as big-endian 16 and 32 bit values for the TIFF structure.
  const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
  // Writes a 32 bit value in big-endian order.
  const u32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  // Writes a 32 bit value in little-endian order, which the WebP container needs.
  const u32le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  // Turns a string into its character codes, one byte per character.
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  
  // Block: converts a decimal coordinate into degrees, minutes and seconds as rationals, the GPS format.
  function dmsRationals(value: number): number[] {
    // Works with the absolute value; the sign is written separately as N or S, or E or W.
    const abs = Math.abs(value);
    // Whole degrees part.
    const degrees = Math.floor(abs);
    // Fractional minutes left after the whole degrees.
    const minutesFull = (abs - degrees) * 60;
    // Whole minutes part.
    const minutes = Math.floor(minutesFull);
    // Remaining fraction converted to seconds.
    const seconds = (minutesFull - minutes) * 60;
    return [
      ...u32(degrees), ...u32(1),
      ...u32(minutes), ...u32(1),
      // Each value is stored as a numerator over a denominator, so seconds keep four decimal places.
      ...u32(Math.round(seconds * 10000)), ...u32(10000),
    ];
  }
  
  /** Big-endian TIFF structure with the requested EXIF tags, or null if none. */
  // Block: builds a big-endian TIFF block with the requested EXIF, GPS and orientation tags, or null.
  function buildTiff(options: FixtureOptions): number[] | null {
    // Pulls the requested values out of the options object.
    const { latitude, longitude, dateTime, orientation } = options;
    // GPS needs both coordinates, so a single coordinate is ignored.
    const hasGps = latitude !== undefined && longitude !== undefined;
    // True when a non-empty date string was given.
    const hasDate = Boolean(dateTime);
    // Orientation is written only when a value is supplied.
    const hasOrientation = orientation !== undefined;
  
    // Counts the entries that will go in the main directory.
    const ifd0Count = Number(hasOrientation) + Number(hasDate) + Number(hasGps);
    // No tags at all means no TIFF block, so the caller skips the EXIF segment.
    if (ifd0Count === 0) return null;
  
    // Size in bytes of a directory: the count, twelve bytes per entry, and the next-directory pointer.
    const ifdSize = (entries: number) => 2 + 12 * entries + 4;
    // Where the EXIF sub-directory starts, right after the main directory.
    const exifOffset = 8 + ifdSize(ifd0Count);
    // Where the GPS sub-directory starts, after the EXIF one when it is present.
    const gpsOffset = exifOffset + (hasDate ? ifdSize(1) : 0);
    // Where the value data begins, after all the directories.
    const dataStart = gpsOffset + (hasGps ? ifdSize(4) : 0);
  
    // Collects the out-of-line value bytes as they are written.
    const data: number[] = [];
    // Appends bytes to the value area and returns their absolute offset for an entry to point at.
    const place = (bytes: number[]) => {
      const offset = dataStart + data.length;
      data.push(...bytes);
      return offset;
    };
    // Builds one 12 byte directory entry: tag, type, count, then the value or an offset to it.
    const entry = (tag: number, type: number, count: number, value: number[]) => [
      ...u16(tag), ...u16(type), ...u32(count), ...value,
    ];
    // Builds a directory with its entry count and a zero next-pointer that ends the chain.
    const ifd = (entries: number[][]) => [...u16(entries.length), ...entries.flat(), ...u32(0)];
  
    // Starts the main directory's entry list.
    const ifd0: number[][] = [];
    // Orientation is a SHORT value, stored in the first two bytes of the four byte value slot.
    if (hasOrientation) ifd0.push(entry(0x0112, 3, 1, [...u16(orientation), 0, 0]));
    // Points the main directory at the EXIF sub-directory with a LONG offset.
    if (hasDate) ifd0.push(entry(0x8769, 4, 1, u32(exifOffset)));
    // Points the main directory at the GPS sub-directory.
    if (hasGps) ifd0.push(entry(0x8825, 4, 1, u32(gpsOffset)));
  
    // Builds the bytes of the EXIF sub-directory.
    const exifIfd: number[] = [];
    // Writes the date tag only when a date is present.
    if (hasDate) {
      // Date string as ASCII with a terminating zero, which is the EXIF ASCII format.
      const bytes = [...text(dateTime as string), 0];
      // Adds the DateTimeOriginal entry and places its text in the data area.
      exifIfd.push(...ifd([entry(0x9003, 2, bytes.length, u32(place(bytes)))]));
    }
  
    // Builds the GPS sub-directory only when coordinates are given.
    const gpsIfd: number[] = [];
    if (hasGps) {
      // Writes the four GPS tags: latitude reference, latitude, longitude reference and longitude.
      gpsIfd.push(...ifd([
        // N or S chosen from the sign, padded to four bytes.
        entry(0x0001, 2, 2, [...text(latitude >= 0 ? "N" : "S"), 0, 0, 0]),
        // Latitude degrees stored as rationals in the data area.
        entry(0x0002, 5, 3, u32(place(dmsRationals(latitude)))),
        // E or W chosen from the sign.
        entry(0x0003, 2, 2, [...text(longitude >= 0 ? "E" : "W"), 0, 0, 0]),
        // Longitude degrees stored as rationals in the data area.
        entry(0x0004, 5, 3, u32(place(dmsRationals(longitude)))),
      ]));
    }
  
    // Block: assembles the TIFF file: big-endian header, main directory, sub-directories and value data.
    return [
      // MM marks big-endian order, 42 is the TIFF magic number, and offset 8 points at the main directory.
      ...text("MM"), ...u16(42), ...u32(8),
      // Joins the parts in the order the offsets above assume.
      ...ifd(ifd0), ...exifIfd, ...gpsIfd, ...data,
    ];
  }
  
  // Block: wraps a payload in a JPEG marker segment with its two byte length, which counts itself.
  function jpegSegment(marker: number, payload: number[]): number[] {
    // The length includes the two length bytes, so the payload size gets 2 added.
    return [0xff, marker, ...u16(payload.length + 2), ...payload];
  }
  
  // Block: builds a small JPEG with optional EXIF, XMP and comment segments around fake picture data.
  export function makeJpeg(
    // Default options are empty, which gives a JPEG with no metadata.
    options: FixtureOptions = {},
    // Optional extras: an XMP packet and a comment string.
    extras: { comment?: string; xmp?: string } = {},
  ): Uint8Array {
    // Builds the EXIF payload only if an EXIF option was given.
    const tiff = buildTiff(options);
    // Assembles the JPEG bytes in file order.
    const bytes = [
      // Start-of-image marker.
      0xff, 0xd8,
      // JFIF header segment, which most JPEG readers expect first.
      ...jpegSegment(0xe0, [...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
      // Adds the EXIF segment with its Exif identifier and TIFF block, only when there is one.
      ...(tiff ? jpegSegment(0xe1, [...text("Exif"), 0, 0, ...tiff]) : []),
      // Adds an XMP packet in an APP1 segment with the Adobe namespace header, when requested.
      ...(extras.xmp
        ? jpegSegment(0xe1, [...text("http://ns.adobe.com/xap/1.0/"), 0, ...text(extras.xmp)])
        : []),
      // Adds a comment segment when one is requested.
      ...(extras.comment ? jpegSegment(0xfe, text(extras.comment)) : []),
      // Start-of-scan marker and its header, which comes before the fake scan data.
      0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
      // Writes the fake picture data bytes.
      ...SCAN_DATA,
      // End-of-image marker.
      0xff, 0xd9,
    ];
    // Converts the byte array into a typed array for the caller.
    return Uint8Array.from(bytes);
  }
  
  // Block: builds a PNG chunk with its length, type, data and a zero CRC placeholder.
  function pngChunk(type: string, data: number[]): number[] {
    // Length, type, data, then a placeholder CRC that the code under test does not verify.
    return [...u32(data.length), ...text(type), ...data, 0, 0, 0, 0]; // CRC not checked
  }
  
  // Block: builds a minimal PNG with optional EXIF and text chunks, for testing metadata removal.
  export function makePng(options: { withMetadata: boolean }): Uint8Array {
    // EXIF block with fixed test coordinates and a fixed capture date.
    const tiff = buildTiff({ latitude: 38.9, longitude: -95.2, dateTime: "2024:06:03 16:12:09" });
    // Joins the PNG signature, header, optional metadata chunks, image data and end marker.
    return Uint8Array.from([
      // The eight PNG signature bytes that identify the file type.
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      // Header chunk declaring a one-pixel, 8-bit RGB image.
      ...pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
      // Adds the EXIF chunk only when the metadata flag is set.
      ...(options.withMetadata ? pngChunk("eXIf", tiff as number[]) : []),
      // Adds a text chunk holding a secret comment, so a test can confirm it is stripped.
      ...(options.withMetadata ? pngChunk("tEXt", [...text("Comment"), 0, ...text("secret")]) : []),
      // Image data chunk holding the fake scan bytes.
      ...pngChunk("IDAT", SCAN_DATA),
      // Empty end chunk that closes the file.
      ...pngChunk("IEND", []),
    ]);
  }
  
  // Block: builds a WebP chunk with a little-endian length, padded to an even size.
  function webpChunk(type: string, data: number[]): number[] {
    // RIFF chunks must be word aligned, so an odd length gets a zero pad byte.
    return [...text(type), ...u32le(data.length), ...data, ...(data.length % 2 ? [0] : [])];
  }
  
  // Block: builds a minimal WebP file with EXIF and XMP chunks.
  export function makeWebp(): Uint8Array {
    // Lists the chunks in the order the container expects.
    const chunks = [
      // VP8X flags 0x0C = EXIF + XMP present.
      // Extended header whose flags announce that EXIF and XMP chunks are present.
      ...webpChunk("VP8X", [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      // Image data chunk with the fake scan bytes.
      ...webpChunk("VP8 ", SCAN_DATA),
      // EXIF chunk with the Exif identifier and a short payload.
      ...webpChunk("EXIF", [...text("Exif"), 0, 0, 1]),
      // XMP chunk with a minimal, empty packet.
      ...webpChunk("XMP ", text("<x:xmpmeta/>")),
    ];
    // Block: wraps the chunks in a RIFF header with the WEBP form type.
    return Uint8Array.from([
      // RIFF size is the chunk bytes plus the four bytes of the form type.
      ...text("RIFF"), ...u32le(chunks.length + 4), ...text("WEBP"), ...chunks,
    ]);
  }
  
  // Block: checks whether the bytes contain a string, comparing as latin1, for use in test assertions.
  export function contains(haystack: Uint8Array, needle: string): boolean {
    // Converts the bytes to a Node buffer and searches it for the needle.
    return Buffer.from(haystack).includes(Buffer.from(needle, "latin1"));
  }  