/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/reset-password/page.tsx
 * Description: Server page for password reset. It decides whether the reset form can be shown, based on the session claims and the recovery flag, then renders ResetPasswordScreen.
 * Inputs: searchParams promise with an optional error value; the Supabase session cookies.
 * Outputs: Renders ResetPasswordScreen with validSession set to true only for a recent recovery session with no error.
 * Author: Aayush Gajakas
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-12-12
 */

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ResetPasswordScreen } from "@/features/auth/reset-password-screen";
import { isRecentRecovery } from "@/features/auth/recovery-session";

// Block: Server page that decides whether the password reset form can be shown for this visit.
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // Awaits search params; an error param marks the reset link as invalid.
  const params = await searchParams;
  // Creates the server Supabase client to read the current session.
  const supabase = await createSupabaseServerClient();
  // Reads the verified JWT claims from the session; an error means there is no valid session.
  const { data, error } = await supabase.auth.getClaims();

  return (
    <ResetPasswordScreen
      // Block: validSession is true only with clean claims, a recent recovery login and no error flag.
      validSession={!error && isRecentRecovery(data?.claims.amr) && !params.error}
    />
  );
}
