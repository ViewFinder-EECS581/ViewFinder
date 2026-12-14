/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/supabase/server.ts
 * Description: Creates a Supabase server client bound to the current request's cookies, so server code runs queries as the signed-in user.
 * Inputs: Request cookies from next/headers, plus the public Supabase URL and key from the environment.
 * Outputs: Returns a Promise of a server Supabase client; cookie writes are attempted and silently ignored when the context does not allow them.
 * Author: Ibaad Khatib
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, Supabase documentation
 * Creation date: 2026-11-19
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "@/lib/supabase/config";

// Block: async factory that builds a server-side client bound to the current request cookies
export async function createSupabaseServerClient() {
  // Reads the request cookies; awaited because next/headers returns a promise in this version
  const cookieStore = await cookies();
  // Loads the URL and key, throwing if they are not configured
  const { url, key } = getSupabaseConfig();

  // Creates the server client with a cookie adapter that reads and writes through Next
  return createServerClient(
    url,
    key,
    {
      // Adapter that lets Supabase read and write the request cookies, where the session lives
      cookies: {
        // getAll is how Supabase reads the session cookies on each request
        getAll() {
          return cookieStore.getAll();
        },
        // setAll is called when Supabase refreshes or sets session cookies
        setAll(cookiesToSet) {
          // Wraps the cookie writes because they are not allowed in every context
          try {
            // Writes each refreshed cookie back with its options, such as expiry and path
            cookiesToSet.forEach(({ name, value, options }) => {
              // Sets one cookie with the value and options Supabase supplied
              cookieStore.set(name, value, options);
            });
          // Cookie writes throw in server components, so the error is swallowed here
          } catch {
            // Route Handlers can ignore refresh-cookie writes; middleware handles refreshes.
          }
        },
      },
    },
  // Ends the client; it is built per call, so no client is shared between requests
  );
}
