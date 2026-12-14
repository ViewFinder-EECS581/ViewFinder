/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/safe-next-path.ts
 * Description: Makes a post-login redirect target safe by keeping it on this site, and falls back to the home page otherwise.
 * Inputs: next (the requested redirect path, string or null) and origin (this site's origin).
 * Outputs: Returns the same-origin path with its query string and hash, or "/" when the input is missing, external or malformed.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-13
 */

export function safeNextPath(next: string | null, origin: string): string {
  // Rejects missing input and anything that is not a root-relative path starting with a slash
  if (!next?.startsWith("/")) return "/";
  // Try block because the URL constructor throws on malformed input
  try {
    // Resolves the path against the origin, so a relative input becomes a full URL to compare
    const url = new URL(next, origin);
    // Origin must match, and a leading double slash or slash backslash is refused since browsers read it as another host
    return url.origin === origin && !/^\/[/\\]/.test(url.pathname)
      // Keeps the path with its query string and hash so the redirect lands exactly where asked
      ? url.pathname + url.search + url.hash
      // Anything that fails the checks falls back to the home page
      : "/";
  // Malformed input makes the URL constructor throw, which also falls back to the home page
  } catch {
    return "/";
  }
}
