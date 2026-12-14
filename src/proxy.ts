/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/proxy.ts
 * Description: Request proxy that refreshes the Supabase session cookies on each matched request and redirects signed-out users away from the upload, profile, saved and admin routes to the login page.
 * Inputs: NextRequest; Supabase URL and key from getSupabaseConfig(); the request cookies and path.
 * Outputs: Returns a pass-through response carrying any refreshed cookies, or a redirect to LOGIN_PATH with a next parameter for protected paths.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, Supabase documentation
 * Creation date: 2026-11-22
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { LOGIN_PATH } from "@/lib/routes";

// Block: Request proxy that refreshes the Supabase session and guards protected routes.
export async function proxy(request: NextRequest) {
  // Reads the Supabase URL and key used to build the auth client.
  const { url, key } = getSupabaseConfig();
  // Starts with a pass-through response; it may be replaced below to attach refreshed cookies.
  let response = NextResponse.next({ request });

  // Block: Creates a server-side Supabase client bound to this request's cookies.
  const supabase = createServerClient(url, key, {
    cookies: {
      // Block: Reads cookies from the incoming request so the client sees the current session.
      getAll() {
        return request.cookies.getAll();
      },
      // Block: Writes refreshed cookies onto the request and a new response for this request.
      setAll(cookiesToSet, headers) {
        // Copies refreshed cookies onto the request so the same render sees the new session.
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        // Rebuilds the response so it carries the updated request cookies.
        response = NextResponse.next({ request });
        // Copies refreshed cookies onto the response so the browser stores them.
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        // Applies any extra headers the auth library returns along with the cookie update.
        Object.entries(headers).forEach(([name, value]) =>
          response.headers.set(name, value),
        );
      },
    },
  });

  // Validates the session JWT claims from the cookies; data is null when there is no valid session.
  const { data } = await supabase.auth.getClaims();
  // Reads the path and query string of the request being checked.
  const { pathname, search } = request.nextUrl;
  // Block: Redirects signed-out users away from the upload, profile, saved and admin paths to login.
  if (!data?.claims && /^\/(upload|profile|saved|admin)(\/|$)/.test(pathname)) {
    // Builds the login URL on the same origin as the request.
    const login = new URL(LOGIN_PATH, request.url);
    // Stores the original path and query so login can send the user back afterward.
    login.searchParams.set("next", pathname + search);
    // Creates the redirect response to the login page.
    const redirect = NextResponse.redirect(login);
    // Copies cookies set during the session check onto the redirect, so the session refresh is kept.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    // Returns the redirect instead of the pass-through response.
    return redirect;
  }
  // Returns the pass-through response, with any refreshed cookies, for all other requests.
  return response;
}

export const config = {
  // Block: Matcher that skips static assets and images, so the proxy runs on pages and API routes.
  matcher: [
    // Regex that skips _next static and image assets and favicon, so only page requests run the proxy.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
