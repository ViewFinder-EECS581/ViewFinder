export const COLLECTION_TITLE_LIMIT = 40;

export type CollectionTitleResult =
  { valid: true; title: string } | { valid: false; message: string };

export function normalizeCollectionTitle(
  rawTitle: string,
): CollectionTitleResult {
  const title = rawTitle.trim();
  if (!title) {
    return { valid: false, message: "Enter a title for this list." };
  }
  if (title.length > COLLECTION_TITLE_LIMIT) {
    return {
      valid: false,
      message: `List titles must be ${COLLECTION_TITLE_LIMIT} characters or fewer.`,
    };
  }
  return { valid: true, title };
}

export function filterPlaceIdsByMembership(
  placeIds: string[],
  memberships: { viewpoint_id: string }[],
): string[] {
  const memberIds = new Set(
    memberships.map(({ viewpoint_id }) => viewpoint_id),
  );
  return placeIds.filter((id) => memberIds.has(id));
}
