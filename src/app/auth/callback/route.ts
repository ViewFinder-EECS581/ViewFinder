/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/auth/callback/route.ts
 * Description: GET handler for Supabase auth links. It exchanges the one-time code for a session and sends the user onward. Recovery links go to the password reset page; other links go to the home page or the login page with an error.
 * Inputs: Query string with code (one-time auth code) and an optional type parameter, where recovery marks a password reset link.
 * Outputs: Sets the session cookies through the code exchange and returns a redirect to /, /reset-password, /login (with an error flag) or /reset-password?error=invalid.
 * Author: Aiman Boullaouz
 * Collaborators: Aayush Gajakas
 * Other sources: Claude Code (AI assistant), Next.js documentation, Supabase documentation
 * Creation date: 2026-11-22
 */

import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LOGIN_PATH } from "@/lib/routes";

// Block: Callback route for email and OAuth links. It exchanges the code for a session and redirects.
export async function GET(request: Request) {
  // Reads the origin and query parameters from the callback URL.
  const { origin, searchParams } = new URL(request.url);
  // Takes the one-time auth code from the query string.
  const code = searchParams.get("code");
  // Detects recovery links, which must land on the password reset page instead of the home page.
  const isRecovery = searchParams.get("type") === "recovery";

  // Block: Picks the error destination: reset page for recovery links, else login with an error flag.
  const errorDestination = isRecovery
    ? "/reset-password?error=invalid"
    : `${LOGIN_PATH}?authError=confirmation`;

  // Without a code there is nothing to exchange, so the request is treated as an error.
  if (!code) {
    // Redirects to the error destination because there is no code to exchange.
    return NextResponse.redirect(
      new URL(errorDestination, origin),
    );
  }

  // Creates the server Supabase client used to exchange the code for a session.
  const supabase = await createSupabaseServerClient();
  // Trades the one-time code for a session, which sets the auth cookies on success.
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  // Checks whether the code exchange failed.
  if (error) {
    // Redirects to the matching error destination when the exchange failed.
    return NextResponse.redirect(
      new URL(errorDestination, origin),
    );
  }

  // Recovery links go to the reset page, where the user sets a new password.
  if (isRecovery) {
    return NextResponse.redirect(
      new URL("/reset-password", origin),
    );
  }

  // Ordinary sign-in links land on the home page.
  return NextResponse.redirect(new URL("/", origin));
}