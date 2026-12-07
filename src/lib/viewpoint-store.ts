import { mockViewpoints, type Viewpoint } from "./mock-viewpoints";
import {
  richTextText,
  sanitizeRichTextJson,
} from "../features/viewpoints/rich-text";
import { createSupabaseBrowserClient } from "./supabase/client";
import type { Json } from "./supabase/database.types";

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
};

const VIEWPOINT_COLUMNS =
  "id,user_id,title,area,latitude,longitude,description,description_text,image_url,media_path,photo_name,creator,captured_at,created_at";

function fromRow(row: ViewpointRow): SubmittedViewpoint {
  return mapViewpointRow(row, row.image_url);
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
    photoName: row.photo_name,
    photoPath: row.media_path,
    creator: row.creator ?? undefined,
    capturedAt: row.captured_at ?? undefined,
    createdAt: row.created_at,
  };
}

export async function fetchSubmittedViewpoints(): Promise<SubmittedViewpoint[]> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("viewpoints")
    .select(VIEWPOINT_COLUMNS)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load viewpoints: ${error.message}`);
  }
  if (!data) {
    throw new Error("Supabase returned no viewpoint data.");
  }

  return data.map(fromRow);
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

  return data ? fromRow(data) : undefined;
}

export function getAllViewpoints(
  submitted: SubmittedViewpoint[] = [],
): (Viewpoint | SubmittedViewpoint)[] {
  return [...mockViewpoints, ...submitted];
}

export function getMockViewpoint(id: string): Viewpoint | undefined {
  return mockViewpoints.find((viewpoint) => viewpoint.id === id);
}
