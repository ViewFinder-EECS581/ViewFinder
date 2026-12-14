/*
 * Program: EECS 581 Project - ViewFinder
 * File: scripts/seed-viewpoints.mjs
 * Description: Seeding script that inserts the sample viewpoints from seed-data into Supabase, uploading each photo to storage and linking its categories, while skipping rows that already exist.
 * Inputs: Env vars NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SEED_EMAIL, SUPABASE_SEED_PASSWORD, optional SUPABASE_STORAGE_BUCKET; seed-data/viewpoints.json and the photos folder.
 * Outputs: Uploads photos, inserts viewpoint and category rows as the seed account, logs progress, and prints a summary; exits with code 1 on failure.
 * Author: Ibaad Khatib
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-12-08
 */

import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

// Block: this script's folder, used to locate the project root from any working directory
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
// Project root, one level above scripts, where seed-data lives
const projectDirectory = resolve(scriptDirectory, "..");
// Seed file that lists every viewpoint to insert
const seedFile = resolve(projectDirectory, "seed-data/viewpoints.json");
// Folder that holds the photo files named by the seed entries
const photoDirectory = resolve(projectDirectory, "seed-data/photos");
// Upload cap of 10 MB per photo, checked before anything is sent to storage
const maxPhotoBytes = 10 * 1024 * 1024;
// Block: category values a seed entry may use, checked against this list
const allowedCategories = new Set([
  // Allowed categories; ocean is not in categories.ts, so seeded ocean rows would never show
  "river",
  "lake",
  "ocean",
  "waterfall",
  "wetland",
  "mountain",
  "hill",
  "forest",
  "prairie",
  "cliff",
  "canyon",
  "sunrise",
  "sunset",
  "moonrise",
  "dark-sky",
  "seasonal-events",
  "city-lights",
]);
// Creator label stamped on every seeded row; the duplicate check later looks for it
const creator = "ViewFinder Sample Collection";

// Block: per format checks, each giving the storage content type and a byte signature test
const imageTypes = {
  ".jpg": {
    // Content type stored with the upload so browsers render it as a JPEG image
    contentType: "image/jpeg",
    matches(bytes) {
      // Checks the JPEG start marker FF D8 FF rather than trusting the file extension
      return (
        // Needs at least three bytes before the marker can be read
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    },
  },
  ".jpeg": {
    // Same JPEG content type for .jpeg, which is treated exactly like .jpg
    contentType: "image/jpeg",
    matches(bytes) {
      // Same JPEG start-byte check as .jpg; the extension alone is never trusted
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    },
  },
  ".png": {
    // PNG content type, used when the object is stored
    contentType: "image/png",
    matches(bytes) {
      return (
        // PNG files start with an eight byte signature, so eight bytes must be available
        bytes.length >= 8 &&
        bytes
          // Compares the first eight bytes to the standard PNG signature 137 80 78 71 13 10 26 10
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      );
    },
  },
  ".webp": {
    // WebP content type, used when the object is stored
    contentType: "image/webp",
    matches(bytes) {
      return (
        // A WebP header needs at least 12 bytes for its RIFF and WEBP tags
        bytes.length >= 12 &&
        // RIFF tag must sit at the start of the file
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        // WEBP tag at bytes 8 to 12 tells WebP apart from other RIFF formats
        bytes.toString("ascii", 8, 12) === "WEBP"
      );
    },
  },
};

// Block: throws a clear error for any seed entry that breaks a rule, before anything is uploaded
function validateEntry(entry) {
  // Rejects non-objects and arrays, which can never be a valid seed row
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error("Every seed entry must be an object.");
  }
  if (
    // Accepts only version 1 to 8 UUIDs in the standard layout, since the id becomes the row id
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      entry.id,
    )
  ) {
    throw new Error(`Seed entry has an invalid UUID: ${entry.id}`);
  }
  if (
    // Rejects a missing or non-string title before its length is read
    typeof entry.title !== "string" ||
    // Trimmed length must be at least 1, so whitespace-only titles are refused
    entry.title.trim().length < 1 ||
    // Title may be at most 80 characters, the same limit as the upload form
    entry.title.length > 80
  ) {
    throw new Error(`Seed ${entry.id} must have a title of 1-80 characters.`);
  }
  // Area must be a non-empty string, since the card and detail page both show it
  if (typeof entry.area !== "string" || !entry.area.trim()) {
    throw new Error(`Seed ${entry.id} must have a non-empty area.`);
  }
  if (
    // Rejects a missing or non-string description before its length is read
    typeof entry.description !== "string" ||
    // Trimmed description must have at least one character
    entry.description.trim().length < 1 ||
    // Description may be at most 2000 characters, the same limit as the upload form
    entry.description.length > 2000
  ) {
    throw new Error(
      `Seed ${entry.id} must have a description of 1-2000 characters.`,
    );
  }
  // Coordinates must be finite numbers inside the valid latitude and longitude ranges
  if (
    // Latitude must be a finite number, which rejects strings and NaN
    typeof entry.latitude !== "number" ||
    !Number.isFinite(entry.latitude) ||
    // Latitude range is -90 to 90 degrees
    entry.latitude < -90 ||
    entry.latitude > 90 ||
    // Longitude must be a finite number, which rejects strings and NaN
    typeof entry.longitude !== "number" ||
    !Number.isFinite(entry.longitude) ||
    // Longitude range is -180 to 180 degrees
    entry.longitude < -180 ||
    entry.longitude > 180
  ) {
    throw new Error(`Seed ${entry.id} has invalid coordinates.`);
  }
  // Photo must be a bare file name, so a value like ../secret cannot leave the photo folder
  if (
    typeof entry.photo !== "string" ||
    // Rejects any path separator, forward or back slash, in the photo name
    entry.photo !== entry.photo.split(/[\\/]/).at(-1) ||
    // The photo extension must map to one of the allowed image types
    !imageTypes[extname(entry.photo).toLowerCase()]
  ) {
    throw new Error(
      `Seed ${entry.id} must refer to a JPEG, PNG, or WebP file in seed-data/photos.`,
    );
  }
  // Categories must be an array of allowed values with no repeats
  if (
    !Array.isArray(entry.categories) ||
    // Every category must appear in the allowed set above
    entry.categories.some((category) => !allowedCategories.has(category)) ||
    // Repeated categories are refused so the same link row is not inserted twice
    new Set(entry.categories).size !== entry.categories.length
  ) {
    throw new Error(`Seed ${entry.id} has invalid or duplicate categories.`);
  }
}

// Block: validates every entry and reads its photo, returning each entry with its bytes
async function loadPhotos(entries) {
  // Collects prepared entries before any network call, so bad input fails early
  const prepared = [];
  // Tracks ids seen so far, to catch duplicates within the seed file
  const ids = new Set();
  // Checks entries in file order
  for (const entry of entries) {
    // Throws on the first invalid entry, which stops the seed before anything is uploaded
    validateEntry(entry);
    // Duplicate ids would overwrite each other, so the seed is refused
    if (ids.has(entry.id))
      throw new Error(`Duplicate seed ID in configuration: ${entry.id}`);
    // Remembers this id for the duplicate check on later entries
    ids.add(entry.id);

    // Reads the photo bytes from the seed-data photos folder
    const bytes = await readFile(resolve(photoDirectory, entry.photo));
    // Picks the type from the file extension, then the bytes are checked against it
    const type = imageTypes[extname(entry.photo).toLowerCase()];
    // Size and signature checks run together before the photo is accepted
    if (
      // Empty files and anything over the 10 MB cap are refused
      bytes.length === 0 ||
      bytes.length > maxPhotoBytes ||
      // The bytes must match the claimed image type, not just the extension
      !type.matches(bytes)
    ) {
      throw new Error(
        `Photo ${entry.photo} must be a valid image under 10 MB.`,
      );
    }
    // Keeps the entry with its bytes and content type for the upload step
    prepared.push({ entry, bytes, contentType: type.contentType });
  }
  // Returns the prepared list, still in file order
  return prepared;
}

// Block: detects the duplicate error Supabase storage returns when the object already exists
function isDuplicateStorageObject(error) {
  // Storage reports a duplicate as status 409 or the Duplicate error name; both count as present
  return String(error.statusCode) === "409" || error.error === "Duplicate";
}

// Block: adds category links the viewpoint lacks, without duplicating the ones it already has
async function ensureCategories(supabase, viewpointId, categories) {
  // No categories means nothing to add, so return without a query
  if (categories.length === 0) return;

  // Loads the category values already stored for this viewpoint
  const { data: existing, error: selectError } = await supabase
    .from("viewpoint_categories")
    .select("category_value")
    // Limits the read to this viewpoint so rows of other viewpoints are not pulled in
    .eq("viewpoint_id", viewpointId);
  // A failed read stops the seed rather than adding categories blindly
  if (selectError) {
    throw new Error(
      `Could not read categories for viewpoint ${viewpointId}: ${selectError.message}`,
    );
  }

  // Builds a set of the stored values for fast membership checks
  const existingValues = new Set(
    (existing ?? []).map(({ category_value }) => category_value),
  );
  // Starts from the requested categories, then keeps only those not stored yet
  const missing = categories
    // Drops any category value already on the viewpoint, so reruns do not duplicate links
    .filter((category_value) => !existingValues.has(category_value))
    // Shapes each missing value into a join row that links it to this viewpoint
    .map((category_value) => ({ viewpoint_id: viewpointId, category_value }));
  // Nothing missing means nothing to insert
  if (missing.length === 0) return;

  // Inserts all the missing category links in one request
  const { error: insertError } = await supabase
    .from("viewpoint_categories")
    .insert(missing);
  // An insert failure is fatal, so the seed never reports success with missing categories
  if (insertError) {
    throw new Error(
      `Could not add categories for viewpoint ${viewpointId}: ${insertError.message}`,
    );
  }
}

// Block: inserts or confirms each prepared viewpoint, uploading its photo and writing its row
export async function seedViewpoints({
  supabase,
  userId,
  bucket = "viewpoints",
  entries,
  preparedPhotos,
  log = console.log,
}) {
  // Uses the photos already loaded when the caller passed them, otherwise loads them now
  const prepared = preparedPhotos ?? (await loadPhotos(entries));
  // Counts rows newly inserted during this run
  let inserted = 0;
  // Counts rows that were already present and therefore skipped
  let alreadySeeded = 0;

  // Goes through each prepared entry in file order
  for (const { entry, bytes, contentType } of prepared) {
    // Looks up whether a viewpoint row with this id already exists
    const { data: existing, error: selectError } = await supabase
      .from("viewpoints")
      .select("id,user_id,title,media_path,creator")
      // Matches on the primary key id
      .eq("id", entry.id)
      .maybeSingle();
    // A failed lookup stops the seed rather than guessing whether the row exists
    if (selectError) {
      throw new Error(
        `Could not check viewpoint ${entry.id}: ${selectError.message}`,
      );
    }

    // Storage path is user id plus id, with .jpeg saved as .jpg to match the extension rule
    const mediaPath = `${userId}/${entry.id}${extname(entry.photo).toLowerCase() === ".jpeg" ? ".jpg" : extname(entry.photo).toLowerCase()}`;
    // An existing row is either this same seed or another record that must not be touched
    if (existing) {
      // Compares owner, title, path and creator to tell whether the existing row came from this seed
      const isThisSeed =
        existing.user_id === userId &&
        existing.title === entry.title &&
        existing.media_path === mediaPath &&
        existing.creator === creator;
      // Same seed row: fills in any missing categories and logs it
      if (isThisSeed) {
        // Adds missing category links to the existing row, finishing an earlier partial seed
        await ensureCategories(supabase, entry.id, entry.categories);
        // Logs the row as present; no photo or row changes are written
        log(`Already seeded: ${entry.title}`);
      // Otherwise the id belongs to some other record, which is left alone
      } else {
        // Reports the conflicting record so the developer can fix the seed file
        log(`Skipped existing record: ${entry.title} (${entry.id})`);
      }
      // Counts the entry as already present, whichever branch ran
      alreadySeeded++;
      // Skips the upload and insert for rows that already exist
      continue;
    }

    // Uploads the photo bytes into the viewpoints storage bucket
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      // upsert false means an existing object is reported as a duplicate instead of overwritten
      .upload(mediaPath, bytes, { contentType, upsert: false });
    // A duplicate from an earlier run is fine; any other upload error stops the seed
    if (uploadError && !isDuplicateStorageObject(uploadError)) {
      throw new Error(
        `Could not upload ${entry.photo}: ${uploadError.message}`,
      );
    }

    // Builds the public URL for the uploaded photo, saved on the row as the cover image
    const imageUrl = supabase.storage.from(bucket).getPublicUrl(mediaPath)
      .data.publicUrl;
    // Inserts the viewpoint row with the owner id and the seed fields
    const { error: insertError } = await supabase.from("viewpoints").insert({
      // Uses the seed id, so reruns recognize this row
      id: entry.id,
      // Owner is the seed account that signed in, the user this script runs as
      user_id: userId,
      title: entry.title,
      area: entry.area,
      latitude: entry.latitude,
      longitude: entry.longitude,
      // Wraps the plain description in a minimal rich text document, matching the editor format
      description: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: entry.description }],
          },
        ],
      },
      // Plain text copy of the description, stored next to the rich text document
      description_text: entry.description,
      // Public URL of the uploaded photo, kept on the row
      image_url: imageUrl,
      media_path: mediaPath,
      // Original photo file name, kept on the row as stored
      photo_name: entry.photo,
      // Fixed creator label, which the duplicate check looks for on later runs
      creator,
      // No capture date for seed photos, so the UI shows none
      captured_at: null,
    });
    // An insert failure stops the seed with a clear message
    if (insertError) {
      throw new Error(
        `Could not insert viewpoint ${entry.title}: ${insertError.message}`,
      );
    }

    // Adds the category links after the row exists, since they point at the viewpoint id
    await ensureCategories(supabase, entry.id, entry.categories);
    // Counts this entry as newly inserted
    inserted++;
    // Logs the title so the run output shows progress
    log(`Seeded: ${entry.title}`);
  }

  // Returns the counts so main can print a summary
  return { inserted, alreadySeeded };
}

// Block: entry point that reads env values, signs in the seed account and runs the seed
async function main() {
  // Reads the Supabase URL from the environment, the same way the app does
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Publishable key used for sign-in and the requests after it
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  // Email of the seed account, which becomes the owner of the rows it creates
  const email = process.env.SUPABASE_SEED_EMAIL;
  // Password read from the environment instead of being written into the script
  const password = process.env.SUPABASE_SEED_PASSWORD;
  // Stops before reading any file when a required value is missing
  if (!supabaseUrl || !publishableKey || !email || !password) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SEED_EMAIL, and SUPABASE_SEED_PASSWORD in .env.local.",
    );
  }

  // Reads and parses the seed file, which must be a JSON array of entries
  const entries = JSON.parse(await readFile(seedFile, "utf8"));
  // Refuses an empty or non-array file, which would seed nothing
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(
      "seed-data/viewpoints.json must contain at least one viewpoint.",
    );
  }
  // Validates and loads every photo first, so a bad entry fails before anything is uploaded
  const preparedPhotos = await loadPhotos(entries);

  // Creates the client with session features off, since this is a one-shot script
  const supabase = createClient(supabaseUrl, publishableKey, {
    // Session storage and URL detection are browser features the script does not need
    auth: {
      // No token refresh, since the script finishes in one short run
      autoRefreshToken: false,
      // Session is not saved to disk or storage
      persistSession: false,
      // Session is not read from the URL, which a script never has
      detectSessionInUrl: false,
    },
  });
  // Signs in as the seed account, which yields the user id that will own the rows
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  // Stops when sign-in failed or no user came back
  if (error || !data.user) {
    // Throws with the Supabase error, so the reason for the failed sign-in is visible
    throw new Error(
      `Could not sign in with the seed account: ${error?.message ?? "No user returned."}`,
    );
  }

  // Runs the seed as the signed-in user, with the optional bucket name from the environment
  const result = await seedViewpoints({
    supabase,
    userId: data.user.id,
    // Storage bucket name from the environment, defaulting to viewpoints
    bucket: process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints",
    entries,
    preparedPhotos,
  });
  // Prints how many rows were inserted and how many were already present
  console.log(
    `Seed complete: ${result.inserted} inserted, ${result.alreadySeeded} already present.`,
  );
}

// Block: runs main only when this file is launched directly, not when it is imported
if (
  // Checks that a script path was given, so the guard is safe when there is no argv entry
  process.argv[1] &&
  // Compares the launched path with this file, so importing the helpers does not seed anything
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  // Starts the seed and catches any failure
  main().catch((error) => {
    // Prints only the error message, keeping stack traces out of the output
    console.error(error instanceof Error ? error.message : "Seed failed.");
    // Sets a failing exit code so the shell or CI sees the failure
    process.exitCode = 1;
  });
}
