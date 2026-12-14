/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/supabase/client.ts
 * Description: Creates one shared Supabase browser client for client components and caches it so later calls reuse the same instance.
 * Inputs: None (reads the public Supabase URL and key through getSupabaseConfig).
 * Outputs: Returns the shared SupabaseClient typed with the Database schema, creating it on the first call.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-11-22
 */

"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database.types";

// Block: module-level cache, so every caller in the page shares one browser client instance
let browserClient: SupabaseClient<Database> | undefined;

// Block: returns the typed browser client, creating it only on the first call
export function createSupabaseBrowserClient(): SupabaseClient<Database> {
  // Returns the cached client on later calls, so only one client exists per page
  if (browserClient) return browserClient;

  // Reads the URL and publishable key, throwing a clear error if either is missing
  const { url, key } = getSupabaseConfig();
  // Creates the browser client with the Database types so every query is typed
  browserClient = createBrowserClient<Database>(url, key);
  // Stores the new client before returning it, so the next call reuses it
  return browserClient;
}
