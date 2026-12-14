/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/share-link.ts
 * Description: Builds the absolute link to a viewpoint page and copies it, trying the clipboard, then the Web Share sheet, and reporting fallback if both fail.
 * Inputs: Origin string, viewpoint id, injected clipboard and share functions, and an optional title; in the browser these come from navigator.
 * Outputs: buildViewpointShareUrl returns the URL string; copyViewpointLink returns "copied", "shared" or "fallback"; getBrowserShareDeps returns the available browser APIs.
 * Author: Alice Mungamuri
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-12
 */

// Block: result of a share attempt, either copied to the clipboard, shared through the OS, or fallback
export type ShareLinkResult = "copied" | "shared" | "fallback";

// Block: optional clipboard writer and share function, injected so the logic can be tested with fakes
export type ShareLinkDeps = {
  // Clipboard writer, absent when the browser has no clipboard API
  clipboard?: { writeText: (text: string) => Promise<void> };
  // Web Share call that takes the URL and an optional title, absent when sharing is unsupported
  share?: (data: { url: string; title?: string }) => Promise<void>;
};

// Block: builds the absolute link to a viewpoint page from the site origin and the viewpoint id
export function buildViewpointShareUrl(origin: string, id: string): string {
  // Strips whitespace and trailing slashes so the joined URL never has a double slash
  const trimmedOrigin = origin.trim().replace(/\/+$/, "");
  // Trims the id so stray spaces from the input do not end up in the URL
  const trimmedId = id.trim();
  // Refuses an empty origin, which would produce a broken relative link
  if (!trimmedOrigin) throw new Error("A share link needs an origin.");
  // Refuses an empty id, which would produce a link to the collection page instead
  if (!trimmedId) throw new Error("A share link needs a viewpoint id.");
  // Encodes the id as one path segment so special characters cannot change the route
  return `${trimmedOrigin}/viewpoints/${encodeURIComponent(trimmedId)}`;
}

// Block: detects the AbortError browsers raise when someone dismisses the share sheet
function isAbortError(error: unknown): boolean {
  return (
    // Checks for a non-null object first, since the thrown value may be anything
    typeof error === "object" &&
    // Null is an object in JavaScript, so it is excluded explicitly before reading the name
    error !== null &&
    "name" in error &&
    // Compares the error name to AbortError, the signal that the person closed the share sheet
    (error as { name: unknown }).name === "AbortError"
  );
}

/**
 * Copies the link, then tries the Web Share API, then reports "fallback" so
 * the caller can show the link in a read-only field for manual copying.
 */
// Block: tries each copy method in order and reports which one succeeded
export async function copyViewpointLink(
  url: string,
  // Pulls the injected clipboard and share functions out of the dependency object
  { clipboard, share }: ShareLinkDeps,
  title?: string,
): Promise<ShareLinkResult> {
  // Only attempts the clipboard when the browser exposes one
  if (clipboard) {
    // Wraps the write because it can reject when the page lacks permission or focus
    try {
      // Writes the link to the system clipboard
      await clipboard.writeText(url);
      // A successful write ends the attempt here with the copied result
      return "copied";
    // A rejected write is not fatal; the next option runs instead of throwing
    } catch {
      // Fall through to the next option.
    }
  }

  // Only attempts the share sheet when the browser supports it
  if (share) {
    // Wraps the share call because the sheet can be dismissed or can fail
    try {
      // Opens the native share sheet with the URL and the title
      await share({ url, title });
      // Reports that the share sheet was used
      return "shared";
    // A real failure falls through to the manual fallback rather than throwing to the caller
    } catch (error) {
      // The person closed the share sheet; nothing failed.
      // Dismissing the share sheet counts as shared, so no fallback field is shown
      if (isAbortError(error)) return "shared";
    }
  }

  // Neither option worked, so the caller shows the link for manual copying
  return "fallback";
}

// Block: collects the clipboard and share functions this browser offers, for copyViewpointLink
export function getBrowserShareDeps(): ShareLinkDeps {
  // No window or navigator during server rendering, so there are no browser deps to offer
  if (typeof navigator === "undefined") return {};
  // Returns only the browser APIs that exist, so the copy routine can try them in order
  return {
    // Passes the clipboard API through; it can be undefined in some insecure contexts
    clipboard: navigator.clipboard,
    share:
      // Exposes Web Share only when the browser has it, otherwise leaves the key undefined
      typeof navigator.share === "function"
        // Wraps navigator.share in an arrow so navigator stays the receiver of the call
        ? (data) => navigator.share(data)
        : undefined,
  // Ends the returned dependency object
  };
}
