import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { findDuplicateViewpoint, sameViewpointLatitudeRange } from "./duplicate-viewpoint";

export const DUPLICATE_MESSAGE = "This viewpoint already exists.";

export type ExistingViewpoint = { id: string; name: string };

/** The saved viewpoint this upload would duplicate, if any. */
export async function findExistingViewpoint(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  upload: { title: string; latitude: number; longitude: number },
): Promise<ExistingViewpoint | null> {
  const latitudes = sameViewpointLatitudeRange(upload.latitude);
  // "*" because older rows may keep the name in a column newer databases lack.
  const { data, error } = await supabase
    .from("viewpoints")
    .select("*")
    .gte("latitude", latitudes.min)
    .lte("latitude", latitudes.max);
  if (error) throw new Error(error.message);

  const candidates = (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.title ?? row.name ?? ""),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
  const match = findDuplicateViewpoint(candidates, { ...upload, name: upload.title });
  return match ? { id: match.id, name: match.name } : null;
}