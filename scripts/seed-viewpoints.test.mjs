import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { seedViewpoints } from "./seed-viewpoints.mjs";

const entries = JSON.parse(
  await readFile(
    new URL("../seed-data/viewpoints.json", import.meta.url),
    "utf8",
  ),
);

function createInMemorySupabase() {
  const viewpoints = new Map();
  const categories = new Map();
  const uploads = new Map();

  function query(table) {
    let filters = {};
    const builder = {
      select() {
        return this;
      },
      eq(column, value) {
        filters = { ...filters, [column]: value };
        return this;
      },
      async maybeSingle() {
        return { data: viewpoints.get(filters.id) ?? null, error: null };
      },
      then(resolve, reject) {
        const rows = [...categories.values()]
          .flat()
          .filter((row) =>
            Object.entries(filters).every(
              ([column, value]) => row[column] === value,
            ),
          );
        return Promise.resolve({
          data: table === "viewpoint_categories" ? rows : [],
          error: null,
        }).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    viewpoints,
    categories,
    uploads,
    from(table) {
      return {
        select: () => query(table),
        async insert(value) {
          if (table === "viewpoints") {
            viewpoints.set(value.id, value);
          } else {
            const existing = categories.get(value[0]?.viewpoint_id) ?? [];
            categories.set(value[0]?.viewpoint_id, [...existing, ...value]);
          }
          return { error: null };
        },
      };
    },
    storage: {
      from() {
        return {
          async upload(path, bytes) {
            if (uploads.has(path)) {
              return {
                error: {
                  statusCode: "409",
                  error: "Duplicate",
                  message: "Already exists",
                },
              };
            }
            uploads.set(path, bytes);
            return { error: null };
          },
          getPublicUrl(path) {
            return {
              data: { publicUrl: `https://example.test/storage/${path}` },
            };
          },
        };
      },
    },
  };
}

describe("viewpoint seeding", () => {
  it("can run twice without duplicating records, uploads, or category links", async () => {
    const supabase = createInMemorySupabase();
    const options = {
      supabase,
      userId: "123e4567-e89b-42d3-a456-426614174000",
      entries,
      log: () => {},
    };

    await expect(seedViewpoints(options)).resolves.toEqual({
      inserted: entries.length,
      alreadySeeded: 0,
    });
    const firstCategoryCount = [...supabase.categories.values()].flat().length;

    await expect(seedViewpoints(options)).resolves.toEqual({
      inserted: 0,
      alreadySeeded: entries.length,
    });

    expect(supabase.viewpoints.size).toBe(entries.length);
    expect(supabase.uploads.size).toBe(entries.length);
    expect([...supabase.categories.values()].flat()).toHaveLength(
      firstCategoryCount,
    );
  });
});
