import type { Viewpoint } from "../../lib/mock-viewpoints";

export type ViewpointSort = "newest" | "rating" | "distance";
type SortableViewpoint = Viewpoint & { distanceMiles?: number };

export function sortViewpoints<T extends SortableViewpoint>(
  viewpoints: readonly T[], sort: ViewpointSort,
): T[] {
  const timestamp = (value?: string) => {
    const parsed = value ? Date.parse(value) : NaN;
    return Number.isFinite(parsed) ? parsed : -Infinity;
  };
  const rating = (view: T) => view.reviewCount && Number.isFinite(view.averageRating)
    ? view.averageRating! : -Infinity;
  return [...viewpoints].sort((a, b) => {
    if (sort === "distance") return (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity);
    if (sort === "rating") return rating(b) - rating(a) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    return timestamp(b.createdAt) - timestamp(a.createdAt);
  });
}
