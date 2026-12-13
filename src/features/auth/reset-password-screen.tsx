"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clearRecoveryCookie } from "./clear-recovery-cookie";

export function ResetPasswordScreen({
  validSession,
}: {
  validSession: boolean;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmation = String(
      formData.get("confirmPassword") ?? "",
    );

    if (!validSession) {
      setError("Your session is invalid. Request a new reset link.");
      return;
    }

    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();

      const { error: updateError } =
        await supabase.auth.updateUser({
          password,
        });

      if (updateError) throw updateError;

      const { error: signOutError } =
        await supabase.auth.signOut();

      if (signOutError) {
        console.error("Sign out failed after password update.");
      }

      await clearRecoveryCookie().catch(() =>
        console.error("Could not clear the recovery cookie."),
      );

      setSuccess(true);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Your password could not be updated. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-main" aria-label="Password reset">
        <div className="login-card">
          <Link className="wordmark" href="/" aria-label="ViewFinder home">
            <span className="brand-mark" aria-hidden="true">
              <MapPin size={15} strokeWidth={1.7} />
            </span>
            <span>viewfinder</span>
          </Link>

          <div className="login-heading">
            <span className="eyebrow">Account recovery</span>
            <h2>
              {success
                ? "Password updated."
                : validSession
                  ? "Choose a new password."
                  : "Invalid or expired reset link."}
            </h2>
            <p>
              {success
                ? "You can now sign in with your new password."
                : validSession
                  ? "Enter and confirm your new password below."
                  : "Return to the sign-in page to request a new password reset link."}
            </p>
          </div>

          {validSession && !success && (
            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="field">
                <span>New password</span>
                <Input
                  autoComplete="new-password"
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  type="password"
                  disabled={submitting}
                />
              </label>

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

              <Button
                className="auth-submit"
                disabled={submitting}
                type="submit"
              >
                <span>
                  {submitting
                    ? "Updating password…"
                    : "Update password"}
                </span>
              </Button>
            </form>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {success && (
            <p className="preview-notice" role="status">
              Your password has been successfully reset.
            </p>
          )}

          <Link className="text-button" href="/">
            Back to sign in
          </Link>
        </div>
      </section>
    </main>
  );
}