/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/auth/login-screen.tsx
 * Description: Client sign in, create account and forgot password screen that calls Supabase auth and routes on success.
 * Inputs: confirmationError prop (boolean); email, password and name values typed into the form; the next query parameter.
 * Outputs: Calls Supabase signInWithPassword, signUp or resetPasswordForEmail, shows errors or notices, and redirects to the next path.
 * Author: Aiman Boullaouz
 * Collaborators: Ibaad Khatib, Aayush Gajakas
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-11-05
 */

// Marks this module as client code so the hooks and browser APIs below work
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-next-path";

// Block: the three modes of the form: sign in, create account and forgot password
type AuthMode = "login" | "signup" | "forgot";

// Block: sign in, sign up and password reset flows share one form and submit handler
export function LoginScreen({
  confirmationError = false,
}: {
  confirmationError?: boolean;
}) {
  // Router used to send the user onward after a successful sign in or sign up
  const router = useRouter();
  // Current form mode; starts on sign in and drives the labels and fields shown
  const [mode, setMode] = useState<AuthMode>("login");
  // True while a request is in flight so the buttons and tabs can be disabled
  const [submitting, setSubmitting] = useState(false);
  // Starts with the message for a failed email confirmation link when the page was opened with one
  const [error, setError] = useState(
    confirmationError
      ? "We couldn't confirm that email link. Please try creating your account again."
      : "",
  );
  // Informational message such as the check your email hint or the reset confirmation
  const [notice, setNotice] = useState("");

  // Block: switches the form mode and clears any error or notice from the previous mode
  function changeMode(nextMode: AuthMode) {
    // Switch to the chosen mode
    setMode(nextMode);
    // Drop the old error so it does not carry over into the new mode
    setError("");
    // Drop the old notice for the same reason
    setNotice("");
  }

  // Block: submit handler that runs the auth call for the current mode and routes on success
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Stop the browser from doing a native form post, which would reload the page
    event.preventDefault();
    // Reset messages before every new attempt
    setError("");
    setNotice("");
    // Lock the form while the request runs
    setSubmitting(true);

    // Read the fields from the form data so the inputs stay uncontrolled
    const formData = new FormData(event.currentTarget);
    // Trim the email so stray spaces do not make the sign in fail
    const email = String(formData.get("email") ?? "").trim();
    // Read the password raw and untrimmed, since spaces can be part of it
    const password = String(formData.get("password") ?? "");

    // Wrap the auth calls so any thrown error lands in the catch block below
    try {
      // Create the browser Supabase client for this submission
      const supabase = createSupabaseBrowserClient();

      // Forgot mode sends a reset email instead of signing the user in
      if (mode === "forgot") {
        // Ask Supabase to email a recovery link to the address entered
        const { error: resetError } =
          await supabase.auth.resetPasswordForEmail(email, {
            // Recovery link returns to the auth callback marked as recovery, built from the current origin
            redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
          });

        // Only log when the reset request itself failed
        if (resetError) {
          // Log just the error code so no account detail reaches the console
          console.error("Password reset request failed:", resetError.code);
        }

        // Same generic message whether or not the account exists, so the form does not reveal accounts
        setNotice(
          "If an account exists for this email, you will receive a password reset link.",
        );
        // Stop here since a reset does not sign the user in
        return;
      }

      if (mode === "signup") {
        // Read the display name typed on the sign up form
        const name = String(formData.get("name") ?? "").trim();
        // Create the account, with the display name passed in as user metadata
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            // Store the display name in user metadata for the profile to use
            data: { display_name: name },
            // Confirmation link returns to the auth callback after the user verifies the email
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        // Hand sign up errors to the catch block so the message shows in the form
        if (signUpError) throw signUpError;
        // No session means email confirmation is still required before sign in works
        if (!data.session) {
          // Tell the user to confirm the email; this returns before routing
          setNotice("Check your email to confirm your account, then sign in.");
          // Stop early so the redirect waits until the account is confirmed
          return;
        }
      } else {
        // Sign in with the email and password the user entered
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        // Pass sign in failures to the catch block so the message shows in the form
        if (signInError) throw signInError;
      }

      // Read the next parameter so the user returns to the page they came from
      const next = new URLSearchParams(window.location.search).get("next");
      // safeNextPath checks the target so the redirect stays on this site
      router.replace(safeNextPath(next, window.location.origin));
      // Refresh server components so the new session shows up in the page
      router.refresh();
    // Handle any failure from the auth calls above
    } catch (submitError) {
      // Forgot mode never shows an error, keeping the message generic
      if (mode === "forgot") {
        // Same generic reset message on failure
        setNotice(
          "If an account exists for this email, you will receive a password reset link.",
        );
      } else {
        // Show the real message for Error objects and a generic fallback otherwise
        setError(
          submitError instanceof Error
            ? submitError.message
            : "Authentication failed. Please try again.",
        );
      }
    } finally {
      // Unlock the form once the request finishes, whether it worked or not
      setSubmitting(false);
    }
  }

  // Block: JSX for the card with the brand link, mode heading, tabs, form and messages
  return (
    // Full page shell that centers the login card
    <main className="login-shell">
      <section className="login-main" aria-label="Account access">
        <div className="login-card">
          {/* Brand link back to the home map */}
          <Link className="wordmark" href="/" aria-label="ViewFinder home">
            <span className="brand-mark" aria-hidden="true">
              <MapPin size={15} strokeWidth={1.7} />
            </span>
            <span>viewfinder</span>
          </Link>

          {/* Block: heading and sub text change with the current mode */}
          <div className="login-heading">
            <span className="eyebrow">Welcome to ViewFinder</span>
            <h2>
              {/* Heading text for each mode: reset, sign in or create account */}
              {mode === "forgot"
                ? "Reset your password."
                : mode === "login"
                  ? "Find your way back."
                  : "Leave your mark."}
            </h2>
            {/* Supporting sentence that matches the mode heading */}
            <p>
              {mode === "forgot"
                ? "Enter your email to receive a password reset link."
                : mode === "login"
                  ? "Sign in to pick up where you left off."
                  : "Create an account to save the places you find."}
            </p>
          </div>

          {/* Block: sign in and create account tabs; the active one is highlighted and marked pressed */}
          <div className="auth-tabs" aria-label="Account options">
            <button
              // Highlight the tab that matches the current mode
              className={mode === "login" ? "auth-tab active" : "auth-tab"}
              type="button"
              // aria-pressed tells screen readers which mode is active
              aria-pressed={mode === "login"}
              // Tabs lock while a request is in flight
              disabled={submitting}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
            <button
              // Highlights this tab when create account mode is active
              className={mode === "signup" ? "auth-tab active" : "auth-tab"}
              type="button"
              aria-pressed={mode === "signup"}
              disabled={submitting}
              onClick={() => changeMode("signup")}
            >
              Create account
            </button>
          </div>

          {/* Block: the form; one onSubmit handler serves every mode */}
          <form className="auth-form" onSubmit={handleSubmit}>
            {/* Name field appears only in create account mode and is required there */}
            {mode === "signup" && (
              <label className="field">
                <span>Your name</span>
                <Input
                  autoComplete="name"
                  name="name"
                  placeholder="What should we call you?"
                  required
                />
              </label>
            )}
            {/* Email field is shared by all modes and is required */}
            <label className="field">
              <span>Email address</span>
              <Input
                autoComplete="email"
                name="email"
                placeholder="you@example.com"
                required
                // type email makes the browser check the address format before submit
                type="email"
              />
            </label>

            {/* Password field is hidden in forgot mode since a reset link needs no password */}
            {mode !== "forgot" && (
              <label className="field">
                <span>Password</span>
                <Input
                  // Tells password managers whether to fill a saved password or suggest a new one
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  // Browser enforces the 8 character minimum before submit
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  type="password"
                />
              </label>
            )}

            {/* Forgot password link only appears on the sign in tab */}
            {mode === "login" && (
              <button
                className="text-button"
                type="button"
                disabled={submitting}
                onClick={() => changeMode("forgot")}
              >
                Forgot password?
              </button>
            )}

            {/* Primary button; disabled during a request and labeled for the current mode */}
            <Button className="auth-submit" disabled={submitting} type="submit">
              <span>
                {/* Label shows progress while a request runs, otherwise the mode action */}
                {submitting
                  ? "Please wait…"
                  : mode === "forgot"
                    ? "Send reset link"
                    : mode === "login"
                      ? "Sign in"
                      : "Create account"}
              </span>
            </Button>

            {/* Back to sign in link only appears in forgot mode */}
            {mode === "forgot" && (
              <button
                className="text-button"
                type="button"
                disabled={submitting}
                onClick={() => changeMode("login")}
              >
                Back to sign in
              </button>
            )}
          </form>

          {/* Error from the last failed submit, announced right away with role alert */}
          {error && <p className="form-error" role="alert">{error}</p>}
          {/* Success or info notice in a polite status region */}
          {notice && <p className="preview-notice" role="status">{notice}</p>}
          {/* Visual divider between the form and the guest option */}
          <div className="login-divider">
            <span />
            <span>or</span>
            <span />
          </div>
          {/* Button for guests to skip sign in and go to the map */}
          <button
            className="text-button"
            // Sends the guest straight to the map without signing in
            onClick={() => router.push("/")}
            type="button"
          >
            Explore the map first
          </button>
        </div>
      </section>
    </main>
  );
}