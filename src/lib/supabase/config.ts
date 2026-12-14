/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/supabase/config.ts
 * Description: Reads the public Supabase URL and publishable key from environment variables and throws a clear error when either is missing.
 * Inputs: Environment variables NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and the older NEXT_PUBLIC_SUPABASE_ANON_KEY.
 * Outputs: Returns { url, key } as strings; throws an Error otherwise.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-22
 */

// Block: reads the public Supabase URL and key from the environment, and throws if either is missing
export function getSupabaseConfig() {
  // Public project URL; the NEXT_PUBLIC prefix lets this value reach the browser bundle
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Reads the publishable key first, since that is the current name for the public key
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    // Falls back to the older anon key name so env files written for it still work
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Refuses to continue when either value is unset, so the problem shows up as a clear error
  if (!url || !key) {
    // Error text names the variables to set, which is the fix the developer needs
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  // Returns both values as strings only after the check, so callers never get undefined
  return { url, key };
}
