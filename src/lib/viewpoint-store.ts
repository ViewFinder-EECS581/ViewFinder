import { mockViewpoints, type Viewpoint } from "./mock-viewpoints";
import {
  richTextText,
  sanitizeRichTextJson,
} from "../features/viewpoints/rich-text";
import { createSupabaseBrowserClient } from "./supabase/client";
import type { Json } from "./supabase/database.types";
import { categoriesForValues } from "./categories";

export type ViewpointMediaType = "image" | "video";

export type SubmittedViewpoint = Viewpoint & {
  description: ReturnType<typeof sanitizeRichTextJson>;
  mediaType: ViewpointMediaType;
  photoName: string;
  photoPath: string;
  userId: string;
  createdAt: string;
};

export type ViewpointRow = {
  id: string;
  user_id: string;
  title: string;
  area: string;
  latitude: number;
  longitude: number;
  description: Json;
  description_text: string;
  image_url: string;
  media_path: string;
  photo_name: string;
  creator: string | null;
  captured_at: string | null;
  created_at: string;
  categories?: { category_value: string }[];
  images?: { image_url: string; position: number }[];
};

const VIEWPOINT_COLUMNS =
  "id,user_id,title,area,latitude,longitude,description,description_text,image_url,media_path,photo_name,creator,captured_at,created_at";

function fromRow(row: ViewpointRow): SubmittedViewpoint {
  return mapViewpointRow(row, row.image_url);
}

async function attachCategories(rows: ViewpointRow[]): Promise<ViewpointRow[]> {
  if (rows.length === 0) return rows;
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoint_categories")
    .select("viewpoint_id,category_value")
    .in("viewpoint_id", rows.map(({ id }) => id));
  if (error) throw new Error(`Could not load viewpoint categories: ${error.message}`);

  const byViewpoint = new Map<string, { category_value: string }[]>();
  for (const item of data ?? []) {
    byViewpoint.set(item.viewpoint_id, [
      ...(byViewpoint.get(item.viewpoint_id) ?? []),
      { category_value: item.category_value },
    ]);
  }
  return rows.map((row) => ({ ...row, categories: byViewpoint.get(row.id) ?? [] }));
}

// A failure here (for example, the migration has not been run yet) still leaves
// the cover photo to show, so it does not fail the whole page.
async function attachImages(row: ViewpointRow): Promise<ViewpointRow> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoint_images")
    .select("image_url,position")
    .eq("viewpoint_id", row.id)
    .order("position");
  if (error) {
    console.warn(`Could not load viewpoint photos: ${error.message}`);
    return row;
  }
  return { ...row, images: data ?? [] };
}

export function mapViewpointRow(
  row: ViewpointRow,
  image: string,
): SubmittedViewpoint {
  const description = sanitizeRichTextJson(row.description);
  return {
    id: row.id,
    userId: row.user_id,
    name: row.title,
    area: row.area,
    latitude: row.latitude,
    longitude: row.longitude,
    note: richTextText(description),
    description,
    mediaType: /\.(mp4|webm)$/i.test(row.media_path) ? "video" : "image",
    image,
    // The cover comes first even when it has no viewpoint_images row of its own,
    // which is the case once photos are added to a one-photo viewpoint.
    images: row.images?.length
      ? [...new Set([
          row.image_url,
          ...[...row.images]
            .sort((a, b) => a.position - b.position)
            .map(({ image_url }) => image_url),
        ])].filter(Boolean)
      : undefined,
    photoName: row.photo_name,
    photoPath: row.media_path,
    creator: row.creator ?? undefined,
    capturedAt: row.captured_at ?? undefined,
    createdAt: row.created_at,
    categories: categoriesForValues((row.categories ?? []).map(({ category_value }) => category_value))
      .map(({ value }) => value),
    lightingAstronomy: categoriesForValues((row.categories ?? []).map(({ category_value }) => category_value))
      .filter(({ group }) => group === "lighting-astronomy")
      .map(({ value }) => value as never),
  };
}

export async function fetchSubmittedViewpoints(
  userId?: string,
): Promise<SubmittedViewpoint[]> {
  const query = createSupabaseBrowserClient()
    .from("viewpoints")
    .select(VIEWPOINT_COLUMNS);
  const { data, error } = await (userId ? query.eq("user_id", userId) : query)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load viewpoints: ${error.message}`);
  }
  if (!data) {
    throw new Error("Supabase returned no viewpoint data.");
  }

  const rows = await attachCategories(data as ViewpointRow[]);
  const { data: ratings, error: ratingsError } = await createSupabaseBrowserClient()
    .from("viewpoint_rating_summary")
    .select("viewpoint_id,average_rating,review_count")
    .in("viewpoint_id", rows.map(({ id }) => id));
  if (ratingsError) throw new Error(`Could not load ratings: ${ratingsError.message}`);
  const byId = new Map((ratings ?? []).map((rating) => [rating.viewpoint_id, rating]));
  return rows.map((row) => ({
    ...fromRow(row),
    averageRating: byId.get(row.id)?.average_rating,
    reviewCount: byId.get(row.id)?.review_count ?? 0,
  }));
}

export async function fetchSubmittedViewpoint(
  id: string,
): Promise<SubmittedViewpoint | undefined> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoints")
    .select(VIEWPOINT_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load viewpoint: ${error.message}`);
  }

  if (!data) return undefined;

  const [row] = await attachCategories([data as ViewpointRow]);
  return fromRow(await attachImages(row));
}

export function getMockViewpoint(id: string): Viewpoint | undefined {
  return mockViewpoints.find((viewpoint) => viewpoint.id === id);
}