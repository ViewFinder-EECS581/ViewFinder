/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/profile/public-profile.tsx
 * Description: Public creator page that loads a profile's identity, stats and submitted viewpoints, with loading, error and not-found states.
 * Inputs: slug prop (profile id from the URL); Supabase profiles table, profile_stats RPC and the viewpoint store helper.
 * Outputs: Renders a skeleton while loading, an error or not-found view, or the full profile page with links to each viewpoint.
 * Author: Zain Cheema
 * Collaborators: Aayush Gajakas, Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-08
 */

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

// Block: header with the ViewFinder logo link and a back link, shared by every profile state
function ProfileHeader() {
  return (
    // Header element is the top bar of the profile page
    <header className="profile-header">
      {/* aria-label names the logo link as the map, since the visible text is only the wordmark */}
      <Link className="wordmark" href="/" aria-label="ViewFinder map">
        <span className="brand-mark" aria-hidden="true">
          <MapPin size={14} strokeWidth={1.7} />
        </span>
        <span>viewfinder</span>
      </Link>
      {/* Link back to the map, with an arrow icon */}
      <Link className="profile-back" href="/">
        <ArrowLeft size={16} aria-hidden="true" /> Back to map
      </Link>
    </header>
  );
}

// Block: placeholder shown while the public profile loads, with skeleton blocks
function ProfileLoading() {
  return (
    // aria-busy tells assistive tech the page is still loading
    <main className="profile-shell" aria-busy="true">
      <ProfileHeader />
      {/* Status region announces that the profile is loading */}
      <div className="profile-content" role="status">
        {/* Visually hidden text that screen readers read while the skeleton shows */}
        <span className="sr-only">Loading public profile…</span>
        {/* Gray placeholder blocks that hold the page layout while data loads */}
        <div className="profile-skeleton profile-skeleton-name" />
        <div className="profile-skeleton profile-skeleton-stats" />
        <div className="profile-skeleton profile-skeleton-grid" />
      </div>
    </main>
  );
}

// Block: profile row plus its stats and submitted viewpoints
type Profile = Database["public"]["Tables"]["profiles"]["Row"] & {
  stats?: Database["public"]["Functions"]["profile_stats"]["Returns"][number];
  viewpoints: SubmittedViewpoint[];
};

// Block: loads the profile row, the aggregate stats and the viewpoints in parallel
async function fetchProfile(id: string): Promise<Profile | null> {
  // Reject malformed ids before any query, returning null so the page shows not found
  if (!isProfileId(id)) return null;
  // Create the browser client used for the three queries
  const supabase = createSupabaseBrowserClient();
  // Run the three requests in parallel to shorten the total wait
  const [profile, stats, viewpoints] = await Promise.all([
    // Load the full profile row; maybeSingle returns null instead of an error when no row matches
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    // Call the profile_stats database function for the aggregate counts
    supabase.rpc("profile_stats", { target: id }),
    // Load this user's submitted viewpoints through the shared store helper
    fetchSubmittedViewpoints(id),
  ]);
  // Surface a profile query failure to the error state
  if (profile.error) throw new Error(`Could not load profile: ${profile.error.message}`);
  // Surface a stats failure too, so the page never shows partial numbers silently
  if (stats.error) throw new Error(`Could not load profile stats: ${stats.error.message}`);
  // Combine the row with the first stats row and the viewpoints; null when there is no profile
  return profile.data && { ...profile.data, stats: stats.data[0], viewpoints };
}

// Block: client component that loads the profile for the slug and renders each state
export function PublicProfile({ slug }: { slug: string }) {
  // Loaded profile, or null when none was found
  const [profile, setProfile] = useState<Profile | null>(null);
  // Starts true so the skeleton shows before the first fetch finishes
  const [loading, setLoading] = useState(true);
  // Holds the message when the fetch throws
  const [error, setError] = useState("");

  // Block: runs the fetch again whenever the slug changes
  useEffect(() => {
    // Flag that marks this run as current, so late responses are dropped
    let active = true;

    // Start the fetch for the current slug
    fetchProfile(slug)
      .then((loaded) => {
        // Ignore responses from an old slug or an unmounted component
        if (!active) return;
        // Save the loaded profile
        setProfile(loaded);
        // Mark loading as finished
        setLoading(false);
      })
      // Handle fetch failures, storing their message for display
      .catch((loadError: unknown) => {
        if (!active) return;
        // Show the error message, with a generic fallback for non Error values
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load this profile.",
        );
        // Stop loading on failure too, so the error state can render
        setLoading(false);
      });

    // Block: cleanup marks this run stale when the slug changes or the component unmounts
    return () => {
      // Marks the pending fetch stale so its result is ignored
      active = false;
    };
  }, [slug]);

  // Show the skeleton while the profile loads
  if (loading) return <ProfileLoading />;

  // Block: error view with the message and a link back to the map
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

  // Block: shown when the id is malformed or no profile row exists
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

  // Block: loaded profile page with identity, stats and submitted viewpoints
  return (
    <main className="profile-shell">
      <ProfileHeader />
      <div className="profile-content">
        {/* Block: avatar or initial, display name and bio at the top of the page */}
        <section className="profile-identity" aria-labelledby="profile-name">
          {/* Show the uploaded avatar when one exists */}
          {profile.avatar_url ? (
            <ViewpointThumbnail
              alt={`${profile.display_name}'s avatar`}
              className="profile-page-avatar"
              src={profile.avatar_url}
            />
          ) : (
            // Fallback shows the first letter of the name, hidden from screen readers
            <span className="profile-page-avatar" aria-hidden="true">
              {/* Uppercase first character of the display name used as the avatar initial */}
              {profile.display_name.charAt(0).toUpperCase()}
            </span>
          )}
          <div>
            <p className="eyebrow">ViewFinder creator</p>
            {/* Display name as the page heading, linked to the section label by id */}
            <h1 id="profile-name">{profile.display_name}</h1>
            {/* Bio only renders when the user has written one */}
            {profile.bio && <p className="profile-bio">{profile.bio}</p>}
          </div>
        </section>

        {/* Block: three counts for viewpoints, photos and favorites received */}
        <dl className="profile-stats" aria-label="Profile statistics">
          <div>
            <dt>Viewpoints</dt>
            {/* Falls back to zero when the stats row is missing */}
            <dd>{profile.stats?.viewpoint_count ?? 0}</dd>
          </div>
          <div>
            <dt>Photos</dt>
            {/* Photo total from the stats function */}
            <dd>{profile.stats?.photo_count ?? 0}</dd>
          </div>
          <div>
            <dt>Favorites received</dt>
            {/* Favorites received across this user's viewpoints */}
            <dd>{profile.stats?.favorite_count ?? 0}</dd>
          </div>
        </dl>

        {/* Block: grid of submitted viewpoints or an empty note */}
        <section className="profile-viewpoints" aria-labelledby="viewpoints-heading">
          <h2 id="viewpoints-heading">Submitted viewpoints</h2>
          {/* Empty note when the user has not submitted any viewpoints */}
          {profile.viewpoints.length === 0 ? (
            <p className="profile-empty-copy">No viewpoints yet.</p>
          ) : (
            // Grid of cards, one per viewpoint
            <div className="profile-grid">
              {/* Block: each viewpoint becomes a link card with its media and location */}
              {profile.viewpoints.map((viewpoint) => {
                // Video or image preview chosen from the media URL
                const isVideo = isVideoMediaUrl(viewpoint.image);
                return (
                  // Card links to the viewpoint detail page
                  <Link
                    className="profile-viewpoint-card"
                    href={`/viewpoints/${viewpoint.id}`}
                    key={viewpoint.id}
                  >
                    <div className="profile-viewpoint-media">
                      {isVideo ? (
                        // Muted video with metadata preload shows a frame without downloading the whole file
                        <video src={getDetailImageUrl(viewpoint.image)} muted preload="metadata" />
                      ) : (
                        // Image preview through the thumbnail component
                        <ViewpointThumbnail
                          alt={`Photo of ${viewpoint.name}`}
                          src={viewpoint.image}
                        />
                      )}
                    </div>
                    <div className="profile-viewpoint-copy">
                      <h3>{viewpoint.name}</h3>
                      {/* Location line with the map pin icon and the viewpoint area */}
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
