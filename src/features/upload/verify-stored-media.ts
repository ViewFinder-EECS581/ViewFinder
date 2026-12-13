import { stripImageMetadata } from "./strip-metadata";
import { validateMedia } from "./upload-service";

type MediaStorage = {
  download(path: string): PromiseLike<{ data: Blob | null; error: unknown }>;
};

const EXTENSION_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
};

export async function verifyStoredMedia(
  storage: MediaStorage,
  paths: string[],
): Promise<boolean> {
  for (const path of paths) {
    const { data, error } = await storage.download(path);
    if (error) throw error;
    if (!data) return false;
    const bytes = new Uint8Array(await data.arrayBuffer());
    try {
      const type = validateMedia(bytes.subarray(0, 16), data.type, bytes.length);
      if (EXTENSION_TYPES[path.split(".").pop()!.toLowerCase()] !== type) return false;
      if (
        type !== "video/mp4" &&
        type !== "video/webm" &&
        !Buffer.from(await stripImageMetadata(bytes, type)).equals(bytes)
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}
