"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn } from "@/lib/auth-session";

type AuthMode = "login" | "signup";

export function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    signIn();
    router.push("/map");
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
              {mode === "login" ? "Find your way back." : "Make it yours."}
            </h2>
            <p>
              {mode === "login"
                ? "Sign in to pick up where you left off."
                : "Create an account to save the places you find."}
            </p>
          </div>

          <div className="auth-tabs" aria-label="Account options">
            <button
              className={mode === "login" ? "auth-tab active" : "auth-tab"}
              type="button"
              aria-pressed={mode === "login"}
              onClick={() => {
                setMode("login");
              }}
            >
              Sign in
            </button>
            <button
              className={mode === "signup" ? "auth-tab active" : "auth-tab"}
              type="button"
              aria-pressed={mode === "signup"}
              onClick={() => {
                setMode("signup");
              }}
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
            <Button className="auth-submit" type="submit">
              <span>{mode === "login" ? "Sign in" : "Create account"}</span>
              <span aria-hidden="true">↗</span>
            </Button>
          </form>

          <p className="preview-notice">
            Preview mode · Sign-in will be connected to your account next.
          </p>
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
            Explore the map first <span aria-hidden="true">→</span>
          </button>
        </div>
      </section>
    </main>
  );
}
