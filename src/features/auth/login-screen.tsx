"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthMode = "login" | "signup" | "forgot";

export function LoginScreen({
  confirmationError = false,
}: {
  confirmationError?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(
    confirmationError
      ? "We couldn't confirm that email link. Please try creating your account again."
      : "",
  );
  const [notice, setNotice] = useState("");

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "forgot") {
        const { error: resetError } =
          await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
          });

        if (resetError) {
          console.error("Password reset request failed:", resetError.code);
        }

        setNotice(
          "If an account exists for this email, you will receive a password reset link.",
        );
        return;
      }

      if (mode === "signup") {
        const name = String(formData.get("name") ?? "").trim();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your email to confirm your account, then sign in.");
          return;
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) throw signInError;
      }

      const next = new URLSearchParams(window.location.search).get("next");
      const destination =
        next?.startsWith("/") && !next.startsWith("//") ? next : "/map";
      router.replace(destination);
      router.refresh();
    } catch (submitError) {
      if (mode === "forgot") {
        setNotice(
          "If an account exists for this email, you will receive a password reset link.",
        );
      } else {
        setError(
          submitError instanceof Error
            ? submitError.message
            : "Authentication failed. Please try again.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-main" aria-label="Account access">
        <div className="login-card">
          <Link className="wordmark" href="/" aria-label="ViewFinder home">
            <span className="brand-mark" aria-hidden="true">
              <MapPin size={15} strokeWidth={1.7} />
            </span>
            <span>viewfinder</span>
          </Link>

          <div className="login-heading">
            <span className="eyebrow">Welcome to ViewFinder</span>
            <h2>
              {mode === "forgot"
                ? "Reset your password."
                : mode === "login"
                  ? "Find your way back."
                  : "Leave your mark."}
            </h2>
            <p>
              {mode === "forgot"
                ? "Enter your email to receive a password reset link."
                : mode === "login"
                  ? "Sign in to pick up where you left off."
                  : "Create an account to save the places you find."}
            </p>
          </div>

          <div className="auth-tabs" aria-label="Account options">
            <button
              className={mode === "login" ? "auth-tab active" : "auth-tab"}
              type="button"
              aria-pressed={mode === "login"}
              disabled={submitting}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
            <button
              className={mode === "signup" ? "auth-tab active" : "auth-tab"}
              type="button"
              aria-pressed={mode === "signup"}
              disabled={submitting}
              onClick={() => changeMode("signup")}
            >
              Create account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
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
            <label className="field">
              <span>Email address</span>
              <Input
                autoComplete="email"
                name="email"
                placeholder="you@example.com"
                required
                type="email"
              />
            </label>

            {mode !== "forgot" && (
              <label className="field">
                <span>Password</span>
                <Input
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  type="password"
                />
              </label>
            )}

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

            <Button className="auth-submit" disabled={submitting} type="submit">
              <span>
                {submitting
                  ? "Please wait…"
                  : mode === "forgot"
                    ? "Send reset link"
                    : mode === "login"
                      ? "Sign in"
                      : "Create account"}
              </span>
            </Button>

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

          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="preview-notice" role="status">{notice}</p>}
          <div className="login-divider">
            <span />
            <span>or</span>
            <span />
          </div>
          <button
            className="text-button"
            onClick={() => router.push("/map")}
            type="button"
          >
            Explore the map first
          </button>
        </div>
      </section>
    </main>
  );
}