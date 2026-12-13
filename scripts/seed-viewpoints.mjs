import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(scriptDirectory, "..");
const seedFile = resolve(projectDirectory, "seed-data/viewpoints.json");
const photoDirectory = resolve(projectDirectory, "seed-data/photos");
const maxPhotoBytes = 10 * 1024 * 1024;
const allowedCategories = new Set([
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
const creator = "ViewFinder Sample Collection";

const imageTypes = {
  ".jpg": {
    contentType: "image/jpeg",
    matches(bytes) {
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    },
  },
  ".jpeg": {
    contentType: "image/jpeg",
    matches(bytes) {
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    },
  },
  ".png": {
    contentType: "image/png",
    matches(bytes) {
      return (
        bytes.length >= 8 &&
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      );
    },
  },
  ".webp": {
    contentType: "image/webp",
    matches(bytes) {
      return (
        bytes.length >= 12 &&
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
      );
    },
  },
};

function validateEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error("Every seed entry must be an object.");
  }
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      entry.id,
    )
  ) {
    throw new Error(`Seed entry has an invalid UUID: ${entry.id}`);
  }
  if (
    typeof entry.title !== "string" ||
    entry.title.trim().length < 1 ||
    entry.title.length > 80
  ) {
    throw new Error(`Seed ${entry.id} must have a title of 1-80 characters.`);
  }
  if (typeof entry.area !== "string" || !entry.area.trim()) {
    throw new Error(`Seed ${entry.id} must have a non-empty area.`);
  }
  if (
    typeof entry.description !== "string" ||
    entry.description.trim().length < 1 ||
    entry.description.length > 2000
  ) {
    throw new Error(
      `Seed ${entry.id} must have a description of 1-2000 characters.`,
    );
  }
  if (
    typeof entry.latitude !== "number" ||
    !Number.isFinite(entry.latitude) ||
    entry.latitude < -90 ||
    entry.latitude > 90 ||
    typeof entry.longitude !== "number" ||
    !Number.isFinite(entry.longitude) ||
    entry.longitude < -180 ||
    entry.longitude > 180
  ) {
    throw new Error(`Seed ${entry.id} has invalid coordinates.`);
  }
  if (
    typeof entry.photo !== "string" ||
    entry.photo !== entry.photo.split(/[\\/]/).at(-1) ||
    !imageTypes[extname(entry.photo).toLowerCase()]
  ) {
    throw new Error(
      `Seed ${entry.id} must refer to a JPEG, PNG, or WebP file in seed-data/photos.`,
    );
  }
  if (
    !Array.isArray(entry.categories) ||
    entry.categories.some((category) => !allowedCategories.has(category)) ||
    new Set(entry.categories).size !== entry.categories.length
  ) {
    throw new Error(`Seed ${entry.id} has invalid or duplicate categories.`);
  }
}

async function loadPhotos(entries) {
  const prepared = [];
  const ids = new Set();
  for (const entry of entries) {
    validateEntry(entry);
    if (ids.has(entry.id))
      throw new Error(`Duplicate seed ID in configuration: ${entry.id}`);
    ids.add(entry.id);

    const bytes = await readFile(resolve(photoDirectory, entry.photo));
    const type = imageTypes[extname(entry.photo).toLowerCase()];
    if (
      bytes.length === 0 ||
      bytes.length > maxPhotoBytes ||
      !type.matches(bytes)
    ) {
      throw new Error(
        `Photo ${entry.photo} must be a valid image under 10 MB.`,
      );
    }
    prepared.push({ entry, bytes, contentType: type.contentType });
  }
  return prepared;
}

function isDuplicateStorageObject(error) {
  return String(error.statusCode) === "409" || error.error === "Duplicate";
}

async function ensureCategories(supabase, viewpointId, categories) {
  if (categories.length === 0) return;

  const { data: existing, error: selectError } = await supabase
    .from("viewpoint_categories")
    .select("category_value")
    .eq("viewpoint_id", viewpointId);
  if (selectError) {
    throw new Error(
      `Could not read categories for viewpoint ${viewpointId}: ${selectError.message}`,
    );
  }

  const existingValues = new Set(
    (existing ?? []).map(({ category_value }) => category_value),
  );
  const missing = categories
    .filter((category_value) => !existingValues.has(category_value))
    .map((category_value) => ({ viewpoint_id: viewpointId, category_value }));
  if (missing.length === 0) return;

  const { error: insertError } = await supabase
    .from("viewpoint_categories")
    .insert(missing);
  if (insertError) {
    throw new Error(
      `Could not add categories for viewpoint ${viewpointId}: ${insertError.message}`,
    );
  }
}

export async function seedViewpoints({
  supabase,
  userId,
  bucket = "viewpoints",
  entries,
  preparedPhotos,
  log = console.log,
}) {
  const prepared = preparedPhotos ?? (await loadPhotos(entries));
  let inserted = 0;
  let alreadySeeded = 0;

  for (const { entry, bytes, contentType } of prepared) {
    const { data: existing, error: selectError } = await supabase
      .from("viewpoints")
      .select("id,user_id,title,media_path,creator")
      .eq("id", entry.id)
      .maybeSingle();
    if (selectError) {
      throw new Error(
        `Could not check viewpoint ${entry.id}: ${selectError.message}`,
      );
    }

    const mediaPath = `${userId}/${entry.id}${extname(entry.photo).toLowerCase() === ".jpeg" ? ".jpg" : extname(entry.photo).toLowerCase()}`;
    if (existing) {
      const isThisSeed =
        existing.user_id === userId &&
        existing.title === entry.title &&
        existing.media_path === mediaPath &&
        existing.creator === creator;
      if (isThisSeed) {
        await ensureCategories(supabase, entry.id, entry.categories);
        log(`Already seeded: ${entry.title}`);
      } else {
        log(`Skipped existing record: ${entry.title} (${entry.id})`);
      }
      alreadySeeded++;
      continue;
    }

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(mediaPath, bytes, { contentType, upsert: false });
    if (uploadError && !isDuplicateStorageObject(uploadError)) {
      throw new Error(
        `Could not upload ${entry.photo}: ${uploadError.message}`,
      );
    }

    const imageUrl = supabase.storage.from(bucket).getPublicUrl(mediaPath)
      .data.publicUrl;
    const { error: insertError } = await supabase.from("viewpoints").insert({
      id: entry.id,
      user_id: userId,
      title: entry.title,
      area: entry.area,
      latitude: entry.latitude,
      longitude: entry.longitude,
      description: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: entry.description }],
          },
        ],
      },
      description_text: entry.description,
      image_url: imageUrl,
      media_path: mediaPath,
      photo_name: entry.photo,
      creator,
      captured_at: null,
    });
    if (insertError) {
      throw new Error(
        `Could not insert viewpoint ${entry.title}: ${insertError.message}`,
      );
    }

    await ensureCategories(supabase, entry.id, entry.categories);
    inserted++;
    log(`Seeded: ${entry.title}`);
  }

  return { inserted, alreadySeeded };
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const email = process.env.SUPABASE_SEED_EMAIL;
  const password = process.env.SUPABASE_SEED_PASSWORD;
  if (!supabaseUrl || !publishableKey || !email || !password) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SEED_EMAIL, and SUPABASE_SEED_PASSWORD in .env.local.",
    );
  }

  const entries = JSON.parse(await readFile(seedFile, "utf8"));
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(
      "seed-data/viewpoints.json must contain at least one viewpoint.",
    );
  }
  const preparedPhotos = await loadPhotos(entries);

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) {
    throw new Error(
      `Could not sign in with the seed account: ${error?.message ?? "No user returned."}`,
    );
  }

  const result = await seedViewpoints({
    supabase,
    userId: data.user.id,
    bucket: process.env.SUPABASE_STORAGE_BUCKET ?? "viewpoints",
    entries,
    preparedPhotos,
  });
  console.log(
    `Seed complete: ${result.inserted} inserted, ${result.alreadySeeded} already present.`,
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Seed failed.");
    process.exitCode = 1;
  });
}
