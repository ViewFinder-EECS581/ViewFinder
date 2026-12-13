export type ShareLinkResult = "copied" | "shared" | "fallback";

export type ShareLinkDeps = {
  clipboard?: { writeText: (text: string) => Promise<void> };
  share?: (data: { url: string; title?: string }) => Promise<void>;
};

export function buildViewpointShareUrl(origin: string, id: string): string {
  const trimmedOrigin = origin.trim().replace(/\/+$/, "");
  const trimmedId = id.trim();
  if (!trimmedOrigin) throw new Error("A share link needs an origin.");
  if (!trimmedId) throw new Error("A share link needs a viewpoint id.");
  return `${trimmedOrigin}/viewpoints/${encodeURIComponent(trimmedId)}`;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

/**
 * Copies the link, then tries the Web Share API, then reports "fallback" so
 * the caller can show the link in a read-only field for manual copying.
 */
export async function copyViewpointLink(
  url: string,
  { clipboard, share }: ShareLinkDeps,
  title?: string,
): Promise<ShareLinkResult> {
  if (clipboard) {
    try {
      await clipboard.writeText(url);
      return "copied";
    } catch {
      // Fall through to the next option.
    }
  }

  if (share) {
    try {
      await share({ url, title });
      return "shared";
    } catch (error) {
      // The person closed the share sheet; nothing failed.
      if (isAbortError(error)) return "shared";
    }
  }

  return "fallback";
}

export function getBrowserShareDeps(): ShareLinkDeps {
  if (typeof navigator === "undefined") return {};
  return {
    clipboard: navigator.clipboard,
    share:
      typeof navigator.share === "function"
        ? (data) => navigator.share(data)
        : undefined,
  };
}
