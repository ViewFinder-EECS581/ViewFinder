"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Bookmark, MapPin } from "lucide-react";
import { mockViewpoints, type Viewpoint } from "@/lib/mock-viewpoints";
import {
  fetchSubmittedViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SavedViews() {
  const auth = useAuthSession();
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<SubmittedViewpoint[]>([]);
  const [error, setError] = useState("");
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);

  useEffect(() => {
    if (auth.status !== "signed-in") {
      return;
    }
    let active = true;
    Promise.all([
      createSupabaseBrowserClient()
        .from("saved_viewpoints")
        .select("viewpoint_id,created_at")
        .order("created_at", { ascending: false }),
      fetchSubmittedViewpoints(),
    ])
      .then(([savedResult, viewpoints]) => {
        if (!active) return;
        if (savedResult.error) throw savedResult.error;
        setSavedIds(
          (savedResult.data ?? []).map(({ viewpoint_id }) => viewpoint_id),
        );
        setSubmitted(viewpoints);
        setError("");
        setLoadedForUserId(authUserId);
      })
      .catch(() => {
        if (active) {
          setError("Could not load your saved places. Please try again.");
          setLoadedForUserId(authUserId);
        }
      });
    return () => {
      active = false;
    };
  }, [auth.status, authUserId]);

  if (
    auth.status === "loading" ||
    (auth.status === "signed-in" && loadedForUserId !== authUserId)
  ) {
    return (
      <main className="saved-shell" aria-busy="true">
        <p className="eyebrow">Your places</p>
        <h1>Saved views</h1>
        <p role="status">Loading your saved places…</p>
      </main>
    );
  }

  if (auth.status !== "signed-in") {
    return (
      <main className="saved-shell">
        <Link className="upload-back" href="/map">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
        <p className="eyebrow">Your places</p>
        <h1>Saved views</h1>
        <p>Sign in to keep a personal list of places you like.</p>
        <Link className="favorite-button" href="/?next=%2Fsaved">
          Sign in to continue
        </Link>
      </main>
    );
  }

  const viewpoints = new Map<string, Viewpoint | SubmittedViewpoint>([
    ...mockViewpoints.map((viewpoint) => [viewpoint.id, viewpoint] as const),
    ...submitted.map((viewpoint) => [viewpoint.id, viewpoint] as const),
  ]);
  const saved = savedIds
    .map((id) => viewpoints.get(id))
    .filter((item): item is Viewpoint | SubmittedViewpoint => Boolean(item));

  return (
    <main className="saved-shell">
      <header className="detail-header">
        <Link className="wordmark" href="/map" aria-label="ViewFinder map">
          <span className="brand-mark" aria-hidden="true">
            <MapPin size={14} strokeWidth={1.7} />
          </span>
          <span>viewfinder</span>
        </Link>
        <Link className="upload-back" href="/map">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
      </header>
      <p className="eyebrow">Your places</p>
      <h1>Saved views</h1>
      <p className="saved-intro">Places you’ve bookmarked for later.</p>
      {error && (
        <p className="favorite-error" role="alert">
          {error}
        </p>
      )}
      {!error && saved.length === 0 ? (
        <div className="saved-empty">
          <Bookmark size={22} aria-hidden="true" />
          <h2>No saved places yet</h2>
          <p>Explore the map and save viewpoints you want to come back to.</p>
          <Link className="favorite-button" href="/map">
            Explore the map
          </Link>
        </div>
      ) : (
        <div className="saved-grid">
          {saved.map((viewpoint) => (
            <Link
              className="saved-card"
              href={`/viewpoints/${encodeURIComponent(viewpoint.id)}`}
              key={viewpoint.id}
            >
              <Image
                src={viewpoint.image}
                alt=""
                width={480}
                height={360}
                unoptimized
              />
              <span className="saved-card-copy">
                <strong>{viewpoint.name}</strong>
                <span>{viewpoint.area}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
