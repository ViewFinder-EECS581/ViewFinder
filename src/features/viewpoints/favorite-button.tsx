"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function FavoriteButton({ viewpointId }: { viewpointId: string }) {
  const auth = useAuthSession();
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (auth.status !== "signed-in") {
      setSaved(false);
      return;
    }
    let active = true;
    createSupabaseBrowserClient()
      .from("saved_viewpoints")
      .select("viewpoint_id")
      .eq("viewpoint_id", viewpointId)
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError("Could not check your saved places.");
        else setSaved(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [auth.status, authUserId, viewpointId]);

  if (auth.status === "loading" || auth.status === "error") return null;
  if (auth.status === "signed-out") {
    return (
      <Link
        className="favorite-button"
        href={`/?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}
      >
        <Bookmark size={16} aria-hidden="true" /> Save place
      </Link>
    );
  }

  const userId = auth.user.id;
  async function toggleSaved() {
    if (pending) return;
    setPending(true);
    setError("");
    const nextSaved = !saved;
    const supabase = createSupabaseBrowserClient();
    const result = nextSaved
      ? await supabase
          .from("saved_viewpoints")
          .insert({ user_id: userId, viewpoint_id: viewpointId })
      : await supabase
          .from("saved_viewpoints")
          .delete()
          .eq("viewpoint_id", viewpointId);
    if (result.error)
      setError("Could not update your saved places. Please try again.");
    else setSaved(nextSaved);
    setPending(false);
  }

  return (
    <div className="favorite-control">
      <button
        className="favorite-button"
        type="button"
        onClick={toggleSaved}
        disabled={pending}
        aria-pressed={saved}
      >
        {saved ? (
          <BookmarkCheck size={16} aria-hidden="true" />
        ) : (
          <Bookmark size={16} aria-hidden="true" />
        )}
        {pending ? "Saving…" : saved ? "Saved" : "Save place"}
      </button>
      {error && (
        <span className="favorite-error" role="status">
          {error}
        </span>
      )}
    </div>
  );
}
