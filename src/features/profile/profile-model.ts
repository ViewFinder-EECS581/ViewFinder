import type { SubmittedViewpoint } from "@/lib/viewpoint-store";

export type PublicProfile = {
  name: string;
  slug: string;
  viewpoints: SubmittedViewpoint[];
  photoCount: number;
  favoriteCount: number;
};

export function normalizeProfileSlug(rawSlug: string): string {
  try {
    return decodeURIComponent(rawSlug)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  } catch {
    return rawSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }
}

export function getCreatorProfileSlug(name: string): string {
  return normalizeProfileSlug(name);
}

export function buildPublicProfiles(
  viewpoints: SubmittedViewpoint[],
): PublicProfile[] {
  const profiles = new Map<string, PublicProfile>();

  for (const viewpoint of viewpoints) {
    const name = viewpoint.creator?.trim();
    if (!name) continue;
    const slug = getCreatorProfileSlug(name);
    if (!slug) continue;

    const profile = profiles.get(slug);
    if (profile) {
      profile.viewpoints.push(viewpoint);
      profile.photoCount += 1;
    } else {
      profiles.set(slug, {
        name,
        slug,
        viewpoints: [viewpoint],
        photoCount: 1,
        favoriteCount: 0,
      });
    }
  }

  return [...profiles.values()].sort((a, b) => a.name.localeCompare(b.name));
}
