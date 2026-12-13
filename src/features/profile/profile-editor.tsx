"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineError } from "@/components/ui/inline-error";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { validateProfile, type ProfileInput } from "@/features/profile/profile-model";

export function ProfileEditor() {
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<ProfileInput | null>(null);
  const [errors, setErrors] = useState<ReturnType<typeof validateProfile>>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return setError("Sign in to edit your profile.");
      const { data, error: loadError } = await supabase
        .from("profiles")
        .select("display_name,avatar_url,bio")
        .eq("id", user.id)
        .single();
      if (loadError) return setError("Could not load your profile.");
      setUserId(user.id);
      setProfile({ display_name: data.display_name, avatar_url: data.avatar_url ?? "", bio: data.bio ?? "" });
    });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      display_name: String(form.get("display_name") ?? "").trim(),
      avatar_url: String(form.get("avatar_url") ?? "").trim(),
      bio: String(form.get("bio") ?? "").trim(),
    };
    const fieldErrors = validateProfile(input);
    setErrors(fieldErrors);
    setSaved(false);
    setError("");
    if (Object.keys(fieldErrors).length > 0) return;

    setSubmitting(true);
    const { error: saveError } = await createSupabaseBrowserClient()
      .from("profiles")
      .update({ display_name: input.display_name, avatar_url: input.avatar_url || null, bio: input.bio || null })
      .eq("id", userId);
    setSubmitting(false);
    if (saveError) return setError("Could not save your profile. Please try again.");
    setSaved(true);
  }

  return (
    <main className="login-shell">
      <section className="login-main" aria-label="Edit profile">
        <div className="login-card">
          <div className="login-heading">
            <span className="eyebrow">Your profile</span>
            <h2>Edit your profile.</h2>
          </div>
          {error && <InlineError message={error} />}
          {profile ? (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <label className="field">
                <span>Display name</span>
                <Input name="display_name" defaultValue={profile.display_name} maxLength={100} required aria-invalid={Boolean(errors.display_name)} />
                {errors.display_name && <span className="form-error">{errors.display_name}</span>}
              </label>
              <label className="field">
                <span>Avatar URL (optional)</span>
                <Input name="avatar_url" type="url" defaultValue={profile.avatar_url} placeholder="https://" aria-invalid={Boolean(errors.avatar_url)} />
                {errors.avatar_url && <span className="form-error">{errors.avatar_url}</span>}
              </label>
              <label className="field">
                <span>Bio</span>
                <textarea className="ui-input" name="bio" defaultValue={profile.bio} maxLength={500} rows={4} aria-invalid={Boolean(errors.bio)} />
                {errors.bio && <span className="form-error">{errors.bio}</span>}
              </label>
              <Button className="auth-submit" disabled={submitting} type="submit">
                <span>{submitting ? "Saving..." : "Save profile"}</span>
              </Button>
              {saved && <p className="preview-notice" role="status">Profile saved.</p>}
              <Link className="text-button" href={`/profiles/${userId}`}>
                View your public profile
              </Link>
            </form>
          ) : (
            !error && <p role="status">Loading your profile...</p>
          )}
        </div>
      </section>
    </main>
  );
}
