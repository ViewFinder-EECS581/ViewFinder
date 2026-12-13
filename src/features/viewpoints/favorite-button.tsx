"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Check, ListPlus } from "lucide-react";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { normalizeCollectionTitle } from "@/features/viewpoints/saved-places";

type SavedCollection = { id: string; title: string };

export function FavoriteButton({ viewpointId }: { viewpointId: string }) {
  const auth = useAuthSession();
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  const [saved, setSaved] = useState(false);
  const [visited, setVisited] = useState(false);
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [pendingCollectionId, setPendingCollectionId] = useState("");
  const [newCollectionTitle, setNewCollectionTitle] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (auth.status !== "signed-in") return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    const dataKey = `${authUserId}:${viewpointId}`;

    async function loadPersonalPlaceData() {
      try {
        const [
          savedResult,
          visitedResult,
          collectionsResult,
          membershipResult,
        ] = await Promise.all([
          supabase
            .from("saved_viewpoints")
            .select("viewpoint_id")
            .eq("viewpoint_id", viewpointId)
            .maybeSingle(),
          supabase
            .from("viewpoint_visits")
            .select("viewpoint_id")
            .eq("viewpoint_id", viewpointId)
            .maybeSingle(),
          supabase.from("saved_collections").select("id,title").order("title"),
          supabase
            .from("saved_collection_viewpoints")
            .select("collection_id")
            .eq("viewpoint_id", viewpointId),
        ]);
        if (!active) return;
        const loadError =
          savedResult.error ??
          visitedResult.error ??
          collectionsResult.error ??
          membershipResult.error;
        if (loadError) throw loadError;
        setSaved(Boolean(savedResult.data));
        setVisited(Boolean(visitedResult.data));
        setCollections(collectionsResult.data ?? []);
        setCollectionIds(
          (membershipResult.data ?? []).map(
            ({ collection_id }) => collection_id,
          ),
        );
        setError("");
      } catch {
        if (!active) return;
        setError("Could not load your place lists. Please try again.");
        setSaved(false);
        setVisited(false);
        setCollections([]);
        setCollectionIds([]);
      } finally {
        if (active) setLoadedForUserId(dataKey);
      }
    }

    void loadPersonalPlaceData();
    return () => {
      active = false;
    };
  }, [auth.status, authUserId, viewpointId]);

  if (auth.status === "loading" || auth.status === "error") return null;
  if (auth.status === "signed-out") {
    return (
      <div className="favorite-control">
        <Link
          className="favorite-button"
          href={`/login?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}
        >
          <Bookmark size={16} aria-hidden="true" /> Save or mark this place
        </Link>
        <span className="saved-place-note">
          Sign in to organize places and track visits.
        </span>
      </div>
    );
  }

  const userId = auth.user.id;
  const dataKey = `${authUserId}:${viewpointId}`;
  const isLoaded = loadedForUserId === dataKey;
  const isSaved = isLoaded && saved;
  const isVisited = isLoaded && visited;

  async function toggleSaved() {
    if (pending || !isLoaded) return;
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
    if (result.error) {
      setError("Could not update your saved places. Please try again.");
    } else {
      setSaved(nextSaved);
      if (!nextSaved) setCollectionIds([]);
    }
    setPending(false);
  }

  async function toggleVisited() {
    if (pending || !isLoaded) return;
    setPending(true);
    setError("");
    const result = visited
      ? await createSupabaseBrowserClient()
          .from("viewpoint_visits")
          .delete()
          .eq("viewpoint_id", viewpointId)
      : await createSupabaseBrowserClient()
          .from("viewpoint_visits")
          .insert({ user_id: userId, viewpoint_id: viewpointId });
    if (result.error) {
      setError("Could not update your visit status. Please try again.");
    } else {
      setVisited(!visited);
    }
    setPending(false);
  }

  async function toggleCollection(collectionId: string, checked: boolean) {
    if (pendingCollectionId) return;
    setPendingCollectionId(collectionId);
    setError("");
    const supabase = createSupabaseBrowserClient();
    let result;
    if (checked) {
      if (!saved) {
        const saveResult = await supabase
          .from("saved_viewpoints")
          .insert({ user_id: userId, viewpoint_id: viewpointId });
        if (saveResult.error) {
          setError("Could not save this place. Please try again.");
          setPendingCollectionId("");
          return;
        }
        setSaved(true);
      }
      result = await supabase.from("saved_collection_viewpoints").insert({
        user_id: userId,
        collection_id: collectionId,
        viewpoint_id: viewpointId,
      });
    } else {
      result = await supabase
        .from("saved_collection_viewpoints")
        .delete()
        .eq("collection_id", collectionId)
        .eq("viewpoint_id", viewpointId);
    }
    if (result.error) {
      setError("Could not update this list. Please try again.");
    } else {
      setCollectionIds((current) =>
        checked
          ? [...current, collectionId]
          : current.filter((id) => id !== collectionId),
      );
    }
    setPendingCollectionId("");
  }

  async function createCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const result = normalizeCollectionTitle(newCollectionTitle);
    if (!result.valid) {
      setError(result.message);
      return;
    }
    setPending(true);
    setError("");
    const { data, error: createError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .insert({ user_id: userId, title: result.title })
      .select("id,title")
      .single();
    if (createError) {
      setError(
        createError.code === "23505"
          ? "You already have a list with that title."
          : "Could not create your list. Please try again.",
      );
    } else if (data) {
      setCollections((current) =>
        [...current, data].sort((a, b) => a.title.localeCompare(b.title)),
      );
      setNewCollectionTitle("");
    }
    setPending(false);
  }

  return (
    <div className="favorite-control">
      <div className="saved-place-actions">
        <button
          className="favorite-button"
          type="button"
          onClick={toggleSaved}
          disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          aria-pressed={isSaved}
        >
          {isSaved ? (
            <BookmarkCheck size={16} aria-hidden="true" />
          ) : (
            <Bookmark size={16} aria-hidden="true" />
          )}
          {pending && !pendingCollectionId
            ? "Saving…"
            : isSaved
              ? "Saved"
              : "Save place"}
        </button>
        <button
          className={`favorite-button${isVisited ? " saved-place-visited" : ""}`}
          type="button"
          onClick={toggleVisited}
          disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          aria-pressed={isVisited}
        >
          {isVisited && <Check size={16} aria-hidden="true" />}
          {isVisited ? "Visited" : "Mark visited"}
        </button>
      </div>
      {isLoaded && collections.length > 0 && (
        <fieldset className="place-collection-list" disabled={!isLoaded}>
          <legend>Add to a list</legend>
          {collections.map((collection) => (
            <label key={collection.id}>
              <input
                type="checkbox"
                checked={collectionIds.includes(collection.id)}
                disabled={Boolean(pendingCollectionId)}
                onChange={(event) =>
                  void toggleCollection(collection.id, event.target.checked)
                }
              />
              <span>{collection.title}</span>
            </label>
          ))}
        </fieldset>
      )}
      <form className="new-place-collection" onSubmit={createCollection}>
        <label htmlFor={`new-collection-${viewpointId}`}>Create a list</label>
        <div>
          <input
            id={`new-collection-${viewpointId}`}
            value={newCollectionTitle}
            onChange={(event) => setNewCollectionTitle(event.target.value)}
            maxLength={40}
            placeholder="e.g. Weekend trips"
            disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          />
          <button
            className="favorite-button"
            type="submit"
            disabled={
              pending ||
              Boolean(pendingCollectionId) ||
              !isLoaded ||
              !newCollectionTitle.trim()
            }
          >
            <ListPlus size={16} aria-hidden="true" /> Create
          </button>
        </div>
      </form>
      {!isLoaded && (
        <span className="saved-place-note">Loading your lists…</span>
      )}
      {isLoaded && error && (
        <span className="favorite-error" role="status">
          {error}
        </span>
      )}
    </div>
  );
}
