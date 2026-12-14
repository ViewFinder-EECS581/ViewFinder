/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/demo-mode.ts
 * Description: Small helper that reports whether the app runs in local preview mode, which skips sign-in and uses built-in sample data.
 * Inputs: None (reads the NEXT_PUBLIC_VIEWFINDER_DEMO_MODE environment variable).
 * Outputs: Returns true only when the flag is exactly the string "true", otherwise false.
 * Author: Lily Tran
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-07
 */

/** Local preview mode skips authentication and uses the built-in sample data. */
// Block: exported predicate; only the exact string true turns preview mode on
export function isDemoMode(): boolean {
  // Read from a NEXT_PUBLIC variable, which Next inlines into the client bundle at build time
  return process.env.NEXT_PUBLIC_VIEWFINDER_DEMO_MODE === "true";
}
