"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, MapPin, UserRound } from "lucide-react";
import {
  fetchSubmittedViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import {
  buildPublicProfiles,
  normalizeProfileSlug,
  type PublicProfile,
} from "@/features/profile/profile-model";
import { getDetailImageUrl, isVideoMediaUrl } from "@/features/viewpoints/detail-model";

function ProfileHeader() {
  return (
    <header className="profile-header">
      <Link className="wordmark" href="/map" aria-label="ViewFinder map">
        <span className="brand-mark" aria-hidden="true">
          <MapPin size={14} strokeWidth={1.7} />
        </span>
        <span>viewfinder</span>
      </Link>
      <Link className="profile-back" href="/map">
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

export function PublicProfile({ slug }: { slug: string }) {
  const normalizedSlug = normalizeProfileSlug(slug);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetchSubmittedViewpoints()
      .then((viewpoints: SubmittedViewpoint[]) => {
        if (!active) return;
        setProfile(
          buildPublicProfiles(viewpoints).find(
            (candidate) => candidate.slug === normalizedSlug,
          ) ?? null,
        );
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
  }, [normalizedSlug]);

  if (loading) return <ProfileLoading />;

  if (error) {
    return (
      <main className="profile-shell">
        <ProfileHeader />
        <section className="profile-empty">
          <p className="eyebrow">Couldn&apos;t load profile</p>
          <h1>{error}</h1>
          <Link className="profile-back-link" href="/map">Back to the map</Link>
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
          <Link className="profile-back-link" href="/map">Back to the map</Link>
        </section>
      </main>
    );
  }

  const initial = profile.name.charAt(0).toUpperCase();

  return (
    <main className="profile-shell">
      <ProfileHeader />
      <div className="profile-content">
        <section className="profile-identity" aria-labelledby="profile-name">
          <span className="profile-page-avatar" aria-hidden="true">{initial}</span>
          <div>
            <p className="eyebrow">ViewFinder creator</p>
            <h1 id="profile-name">{profile.name}</h1>
          </div>
        </section>

        <dl className="profile-stats" aria-label="Profile statistics">
          <div>
            <dt>Viewpoints</dt>
            <dd>{profile.viewpoints.length}</dd>
          </div>
          <div>
            <dt>Photos</dt>
            <dd>{profile.photoCount}</dd>
          </div>
          <div>
            <dt>Favorites received</dt>
            <dd>{profile.favoriteCount}</dd>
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
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt={`Photo of ${viewpoint.name}`}
                          src={getDetailImageUrl(viewpoint.image)}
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
