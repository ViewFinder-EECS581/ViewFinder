"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, MapPin } from "lucide-react";
import {
  fetchSubmittedViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { isProfileId } from "@/features/profile/profile-model";
import { getDetailImageUrl, isVideoMediaUrl } from "@/features/viewpoints/detail-model";
import { ViewpointThumbnail } from "@/features/viewpoints/viewpoint-thumbnail";

function ProfileHeader() {
  return (
    <header className="profile-header">
      <Link className="wordmark" href="/" aria-label="ViewFinder map">
        <span className="brand-mark" aria-hidden="true">
          <MapPin size={14} strokeWidth={1.7} />
        </span>
        <span>viewfinder</span>
      </Link>
      <Link className="profile-back" href="/">
        <ArrowLeft size={16} aria-hidden="true" /> Back to map
      </Link>
    </header>
  );
}

function ProfileLoading() {
  return (
    <main className="profile-shell" aria-busy="true">
      <ProfileHeader />
      <div className="profile-content" role="status">
        <span className="sr-only">Loading public profile…</span>
        <div className="profile-skeleton profile-skeleton-name" />
        <div className="profile-skeleton profile-skeleton-stats" />
        <div className="profile-skeleton profile-skeleton-grid" />
      </div>
    </main>
  );
}

type Profile = Database["public"]["Tables"]["profiles"]["Row"] & {
  stats?: Database["public"]["Functions"]["profile_stats"]["Returns"][number];
  viewpoints: SubmittedViewpoint[];
};

async function fetchProfile(id: string): Promise<Profile | null> {
  if (!isProfileId(id)) return null;
  const supabase = createSupabaseBrowserClient();
  const [profile, stats, viewpoints] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("profile_stats", { target: id }),
    fetchSubmittedViewpoints(id),
  ]);
  if (profile.error) throw new Error(`Could not load profile: ${profile.error.message}`);
  if (stats.error) throw new Error(`Could not load profile stats: ${stats.error.message}`);
  return profile.data && { ...profile.data, stats: stats.data[0], viewpoints };
}

export function PublicProfile({ slug }: { slug: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetchProfile(slug)
      .then((loaded) => {
        if (!active) return;
        setProfile(loaded);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load this profile.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) return <ProfileLoading />;

  if (error) {
    return (
      <main className="profile-shell">
        <ProfileHeader />
        <section className="profile-empty">
          <p className="eyebrow">Couldn&apos;t load profile</p>
          <h1>{error}</h1>
          <Link className="profile-back-link" href="/">Back to the map</Link>
        </section>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="profile-shell">
        <ProfileHeader />
        <section className="profile-empty">
          <p className="eyebrow">Nothing here</p>
          <h1>We couldn&apos;t find that profile.</h1>
          <Link className="profile-back-link" href="/">Back to the map</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="profile-shell">
      <ProfileHeader />
      <div className="profile-content">
        <section className="profile-identity" aria-labelledby="profile-name">
          {profile.avatar_url ? (
            <ViewpointThumbnail
              alt={`${profile.display_name}'s avatar`}
              className="profile-page-avatar"
              src={profile.avatar_url}
            />
          ) : (
            <span className="profile-page-avatar" aria-hidden="true">
              {profile.display_name.charAt(0).toUpperCase()}
            </span>
          )}
          <div>
            <p className="eyebrow">ViewFinder creator</p>
            <h1 id="profile-name">{profile.display_name}</h1>
            {profile.bio && <p className="profile-bio">{profile.bio}</p>}
          </div>
        </section>

        <dl className="profile-stats" aria-label="Profile statistics">
          <div>
            <dt>Viewpoints</dt>
            <dd>{profile.stats?.viewpoint_count ?? 0}</dd>
          </div>
          <div>
            <dt>Photos</dt>
            <dd>{profile.stats?.photo_count ?? 0}</dd>
          </div>
          <div>
            <dt>Favorites received</dt>
            <dd>{profile.stats?.favorite_count ?? 0}</dd>
          </div>
        </dl>

        <section className="profile-viewpoints" aria-labelledby="viewpoints-heading">
          <h2 id="viewpoints-heading">Submitted viewpoints</h2>
          {profile.viewpoints.length === 0 ? (
            <p className="profile-empty-copy">No viewpoints yet.</p>
          ) : (
            <div className="profile-grid">
              {profile.viewpoints.map((viewpoint) => {
                const isVideo = isVideoMediaUrl(viewpoint.image);
                return (
                  <Link
                    className="profile-viewpoint-card"
                    href={`/viewpoints/${viewpoint.id}`}
                    key={viewpoint.id}
                  >
                    <div className="profile-viewpoint-media">
                      {isVideo ? (
                        <video src={getDetailImageUrl(viewpoint.image)} muted preload="metadata" />
                      ) : (
                        <ViewpointThumbnail
                          alt={`Photo of ${viewpoint.name}`}
                          src={viewpoint.image}
                        />
                      )}
                    </div>
                    <div className="profile-viewpoint-copy">
                      <h3>{viewpoint.name}</h3>
                      <p><MapPin size={13} aria-hidden="true" /> {viewpoint.area}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
