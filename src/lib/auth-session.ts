/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/lib/auth-session.ts
 * Description: Client hook that reports the current Supabase sign-in state and keeps it updated as the auth state changes.
 * Inputs: None (reads Supabase connection values from the environment through getSupabaseConfig and the browser client).
 * Outputs: Returns an AuthSessionState: loading, signed-out, signed-in with the user, or error with a message when Supabase is not configured.
 * Author: Ibaad Khatib
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), React documentation, Supabase documentation
 * Creation date: 2026-11-19
 */

"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

// Block: discriminated union of the sign-in states, each carrying only the fields that apply
type AuthSessionState =
  // Still waiting for Supabase to report whether a session exists
  | { status: "loading"; user: null; error: null }
  // No session exists
  | { status: "signed-out"; user: null; error: null }
  // A session exists and carries the Supabase user
  | { status: "signed-in"; user: User; error: null }
  // Supabase is misconfigured, and the message explains which variable is missing
  | { status: "error"; user: null; error: string };

// Block: hook that tracks the signed-in user and returns the matching state
export function useAuthSession(): AuthSessionState {
  // Holds the config error message, or null when Supabase is configured correctly
  let configError: string | null = null;
  // Checks the environment config up front so a missing key shows as an error state
  try {
    // Throws when the URL or key is missing; the catch below turns that into the error state
    getSupabaseConfig();
  } catch (error) {
    configError =
      // Uses the thrown Error message when there is one, otherwise a generic fallback text
      error instanceof Error
        ? error.message
        : "Supabase is not configured.";
  }
  // Starts in error when config is broken, otherwise in loading until Supabase reports
  const [state, setState] = useState<AuthSessionState>(() =>
    configError
      ? { status: "error", user: null, error: configError }
      : { status: "loading", user: null, error: null },
  );

  // Block: subscribes to Supabase auth changes and unsubscribes on unmount or config change
  useEffect(() => {
    // Skips subscribing when config is broken, since there is no client to listen to
    if (configError) return;
    // Flag that stops late callbacks from updating state after the effect has been cleaned up
    let active = true;
    // Subscribes to sign-in, sign-out and token refresh events from the browser client
    const { data } = createSupabaseBrowserClient().auth.onAuthStateChange(
      (_event, session) => {
        // Ignores events that arrive after unmount so state is not set on an unmounted component
        if (!active) return;
        // Maps the session to a signed-in or signed-out state
        setState(
          // A session with a user means signed in; anything else counts as signed out
          session?.user
            ? { status: "signed-in", user: session.user, error: null }
            : { status: "signed-out", user: null, error: null },
        );
      },
    );
    // Cleanup runs on unmount or when configError changes, so the listener is removed
    return () => {
      // Blocks late events from the old subscription
      active = false;
      // Removes the auth listener so it does not leak across renders
      data.subscription.unsubscribe();
    };
  // Re-runs only when the config error changes, which in practice is once per page load
  }, [configError]);

  // Returns the latest state to the calling component
  return state;
}
