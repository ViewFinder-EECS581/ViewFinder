/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/profile/profile-editor.tsx
 * Description: Form where the signed in user edits their display name, avatar URL and bio, validated before the profile row is saved.
 * Inputs: The current user from Supabase auth; form fields display_name, avatar_url and bio.
 * Outputs: Reads and updates the profiles table; renders field errors, a saved notice or an error message.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation
 * Creation date: 2026-12-13
 */

"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineError } from "@/components/ui/inline-error";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { validateProfile, type ProfileInput } from "@/features/profile/profile-model";

// Block: lets a signed in user edit their display name, avatar URL and bio
export function ProfileEditor() {
  // Id of the signed in user, used to target their profile row on save
  const [userId, setUserId] = useState("");
  // Loaded profile values; null until the load finishes
  const [profile, setProfile] = useState<ProfileInput | null>(null);
  // Field level validation messages from the last save attempt
  const [errors, setErrors] = useState<ReturnType<typeof validateProfile>>({});
  // Form level message for load or save failures
  const [error, setError] = useState("");
  // True after a successful save, which shows the saved notice
  const [saved, setSaved] = useState(false);
  // True while the save request is in flight
  const [submitting, setSubmitting] = useState(false);

  // Block: loads the signed in user and their profile row once on mount
  useEffect(() => {
    // Create the browser client used for the load
    const supabase = createSupabaseBrowserClient();
    // Fetch the signed in user from the current auth session
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      // Without a user there is nothing to edit, so show a sign in message
      if (!user) return setError("Sign in to edit your profile.");
      // Load this user's profile row
      const { data, error: loadError } = await supabase
        .from("profiles")
        // Select only the three editable columns
        .select("display_name,avatar_url,bio")
        .eq("id", user.id)
        .single();
      // Show a load failure and stop before the form renders
      if (loadError) return setError("Could not load your profile.");
      // Keep the user id for the later update filter
      setUserId(user.id);
      // Fill the form state; null avatar and bio become empty strings for the inputs
      setProfile({ display_name: data.display_name, avatar_url: data.avatar_url ?? "", bio: data.bio ?? "" });
    });
  }, []);

  // Block: validates the submitted fields, then writes the profile row if they pass
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Read the submitted values from the form
    const form = new FormData(event.currentTarget);
    // Trim every field so stray spaces are not saved
    const input = {
      display_name: String(form.get("display_name") ?? "").trim(),
      avatar_url: String(form.get("avatar_url") ?? "").trim(),
      bio: String(form.get("bio") ?? "").trim(),
    };
    // Run the shared validation rules from the profile model
    const fieldErrors = validateProfile(input);
    // Show field messages for each rule that failed
    setErrors(fieldErrors);
    // Hide any old saved notice before the new attempt
    setSaved(false);
    // Clear the form level error from the previous attempt
    setError("");
    // Stop before the network call when any field is invalid
    if (Object.keys(fieldErrors).length > 0) return;

    // Lock the save button while the update runs
    setSubmitting(true);
    // Write the profile; empty optional fields are stored as null, not empty strings
    const { error: saveError } = await createSupabaseBrowserClient()
      .from("profiles")
      .update({ display_name: input.display_name, avatar_url: input.avatar_url || null, bio: input.bio || null })
      // Limit the update to the signed in user's own row
      .eq("id", userId);
    // Unlock the form after the write, whether it worked or not
    setSubmitting(false);
    // Return a generic message so the database error text is not shown to the user
    if (saveError) return setError("Could not save your profile. Please try again.");
    // Show the saved notice after a successful write
    setSaved(true);
  }

  // Block: the profile form with fields, field errors, saved notice and a public profile link
  return (
    <main className="login-shell">
      <section className="login-main" aria-label="Edit profile">
        <div className="login-card">
          <div className="login-heading">
            <span className="eyebrow">Your profile</span>
            <h2>Edit your profile.</h2>
          </div>
          {/* Shows load or save failures through the shared inline error component */}
          {error && <InlineError message={error} />}
          {/* Form only renders once the profile loads; otherwise a loading note shows unless an error exists */}
          {profile ? (
            // noValidate turns off browser checks so the app's own messages are the ones shown
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <label className="field">
                <span>Display name</span>
                {/* Display name input prefilled, with aria-invalid set when validation fails */}
                <Input name="display_name" defaultValue={profile.display_name} maxLength={100} required aria-invalid={Boolean(errors.display_name)} />
                {/* Field message shown only when this field failed validation */}
                {errors.display_name && <span className="form-error">{errors.display_name}</span>}
              </label>
              <label className="field">
                <span>Avatar URL (optional)</span>
                {/* Avatar URL input with URL type and the same invalid flag handling */}
                <Input name="avatar_url" type="url" defaultValue={profile.avatar_url} placeholder="https://" aria-invalid={Boolean(errors.avatar_url)} />
                {/* Avatar error message beneath the field */}
                {errors.avatar_url && <span className="form-error">{errors.avatar_url}</span>}
              </label>
              <label className="field">
                <span>Bio</span>
                {/* Bio is multiline, capped at 500 characters to match the validator */}
                <textarea className="ui-input" name="bio" defaultValue={profile.bio} maxLength={500} rows={4} aria-invalid={Boolean(errors.bio)} />
                {/* Bio error message beneath the field */}
                {errors.bio && <span className="form-error">{errors.bio}</span>}
              </label>
              {/* Save button shows a progress label while the update runs */}
              <Button className="auth-submit" disabled={submitting} type="submit">
                <span>{submitting ? "Saving..." : "Save profile"}</span>
              </Button>
              {/* Polite status line after a successful save */}
              {saved && <p className="preview-notice" role="status">Profile saved.</p>}
              {/* Link to the public profile page built from the user id */}
              <Link className="text-button" href={`/profiles/${userId}`}>
                View your public profile
              </Link>
            </form>
          ) : (
            // Loading note while the profile is fetched, hidden once an error is shown
            !error && <p role="status">Loading your profile...</p>
          )}
        </div>
      </section>
    </main>
  );
}
