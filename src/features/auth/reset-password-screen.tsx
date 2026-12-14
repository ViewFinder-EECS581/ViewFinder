/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/auth/reset-password-screen.tsx
 * Description: Reset page that sets a new password for a valid recovery session, then signs the user out.
 * Inputs: validSession prop (boolean); password and confirmPassword form fields.
 * Outputs: Calls Supabase updateUser and signOut, and renders the form, success message or invalid link message.
 * Author: Aayush Gajakas
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LOGIN_PATH } from "@/lib/routes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

// Block: reset page that sets a new password for a valid recovery session, then signs out
export function ResetPasswordScreen({
  // Passed in by the caller; false means the reset link is invalid or expired
  validSession,
}: {
  validSession: boolean;
}) {
  // True while the password update request is in flight
  const [submitting, setSubmitting] = useState(false);
  // Message shown when validation or the update fails
  const [error, setError] = useState("");
  // Flips to true once the password is changed, which swaps the form for a success note
  const [success, setSuccess] = useState(false);

  // Block: validates both password fields locally, updates the password, then signs out
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Stop the native form submit so the page does not reload
    event.preventDefault();
    // Clear the previous error before validating again
    setError("");

    // Read the form data so the inputs stay uncontrolled
    const formData = new FormData(event.currentTarget);
    // Raw value of the new password field
    const password = String(formData.get("password") ?? "");
    const confirmation = String(
      // Confirmation value from the second field, compared against the first below
      formData.get("confirmPassword") ?? "",
    );

    // Refuse to update when there is no valid recovery session
    if (!validSession) {
      setError("Your session is invalid. Request a new reset link.");
      return;
    }

    // Enforce the 8 character minimum on the client before calling Supabase
    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    // Make sure both entries match before sending anything
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }

    // Lock the form while the update runs
    setSubmitting(true);

    // Wrap the update so any failure reaches the catch block
    try {
      // Create the browser Supabase client for the update call
      const supabase = createSupabaseBrowserClient();

      // Update the password for the user who holds the active recovery session
      const { error: updateError } =
        await supabase.auth.updateUser({
          password,
        });

      // Throw update errors into the catch block so the message is shown
      if (updateError) throw updateError;

      // Sign out after the change so the recovery session cannot be reused
      const { error: signOutError } =
        await supabase.auth.signOut();

      // A sign out failure does not undo the password change, so it is only logged
      if (signOutError) {
        // Logs a fixed message rather than error details
        console.error("Sign out failed after password update.");
      }

      // Show the success state, which replaces the form
      setSuccess(true);
    } catch (submitError) {
      // Handle failures from the update call
      setError(
        // Show the real message for Error objects and a generic fallback otherwise
        submitError instanceof Error
          ? submitError.message
          : "Your password could not be updated. Please try again.",
      );
    // Always clear the submitting flag, even after an error
    } finally {
      setSubmitting(false);
    }
  }

  // Block: JSX for the card with heading, form or notice and back link
  return (
    <main className="login-shell">
      <section className="login-main" aria-label="Password reset">
        <div className="login-card">
          {/* Brand link back to the home map */}
          <Link className="wordmark" href="/" aria-label="ViewFinder home">
            <span className="brand-mark" aria-hidden="true">
              <MapPin size={15} strokeWidth={1.7} />
            </span>
            <span>viewfinder</span>
          </Link>

          {/* Block: heading and sub text switch between success, valid session and invalid session */}
          <div className="login-heading">
            <span className="eyebrow">Account recovery</span>
            {/* Heading for the success, valid session and invalid session cases */}
            <h2>
              {success
                ? "Password updated."
                : validSession
                  ? "Choose a new password."
                  : "Invalid or expired reset link."}
            </h2>
            {/* Supporting sentence matching the same three states */}
            <p>
              {success
                ? "You can now sign in with your new password."
                : validSession
                  ? "Enter and confirm your new password below."
                  : "Return to the sign-in page to request a new password reset link."}
            </p>
          </div>

          {/* Form only shows when the session is valid and the password has not been updated yet */}
          {validSession && !success && (
            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="field">
                <span>New password</span>
                <Input
                  autoComplete="new-password"
                  // Browser enforces the same 8 character minimum as the handler above
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  type="password"
                  disabled={submitting}
                />
              </label>

              {/* Second password field asks the user to re-enter the new value */}
              <label className="field">
                <span>Confirm new password</span>
                <Input
                  autoComplete="new-password"
                  minLength={8}
                  name="confirmPassword"
                  placeholder="Re-enter your password"
                  required
                  type="password"
                  disabled={submitting}
                />
              </label>

              {/* Submit button disabled during the update, label reflects progress */}
              <Button
                className="auth-submit"
                disabled={submitting}
                type="submit"
              >
                <span>
                  {/* Label switches to a progress message while the update runs */}
                  {submitting
                    ? "Updating password…"
                    : "Update password"}
                </span>
              </Button>
            </form>
          )}

          {/* Error paragraph announced right away through role alert */}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {/* Success notice shown once the password has been updated */}
          {success && (
            <p className="preview-notice" role="status">
              Your password has been successfully reset.
            </p>
          )}

          {/* Back link to the sign in page using the shared login path constant */}
          <Link className="text-button" href={LOGIN_PATH}>
            Back to sign in
          </Link>
        </div>
      </section>
    </main>
  );
}