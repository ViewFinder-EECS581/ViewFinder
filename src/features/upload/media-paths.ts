
const OPTIMIZED_IMAGE_PATTERN =
  /-full\.webp$/i;

export function getThumbnailPath(
  mediaPath: string,
): string | undefined {
  if (!OPTIMIZED_IMAGE_PATTERN.test(mediaPath)) {
    return undefined;
  }

  return mediaPath.replace(
    OPTIMIZED_IMAGE_PATTERN,
    "-thumb.webp",
  );
}

export function getThumbnailUrl(
  imageUrl: string,
): string | undefined {
  try {
    const url = new URL(imageUrl);

    const thumbnailPath = getThumbnailPath(url.pathname);

    if (!thumbnailPath) {
      return undefined;
    }

    url.pathname = thumbnailPath;

    return url.toString();
  } catch {
    return undefined;
  }
}

export function getMediaPaths(
  mediaPath: string,
): string[] {
  const thumbnailPath = getThumbnailPath(mediaPath);

  return thumbnailPath
    ? [mediaPath, thumbnailPath]
    : [mediaPath];
}

export function isValidMediaPath(
  mediaPath: string,
  userId: string,
): boolean {
  const parts = mediaPath.split("/");

  if (parts.length !== 2 || parts[0] !== userId) {
    return false;
  }

  const uuid =
    "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

  const pattern = new RegExp(
    `^${uuid}(?:\\.(?:png|jpg|webp|mp4|webm)|-full\\.webp)$`,
    "i",
  );

  return pattern.test(parts[1]);
}