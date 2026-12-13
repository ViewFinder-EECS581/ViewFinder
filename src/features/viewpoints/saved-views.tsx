"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ListPlus,
  MapPin,
  Pencil,
  Trash2,
} from "lucide-react";
import { mockViewpoints, type Viewpoint } from "@/lib/mock-viewpoints";
import {
  fetchSubmittedViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  filterPlaceIdsByMembership,
  normalizeCollectionTitle,
} from "@/features/viewpoints/saved-places";

type SavedCollection = { id: string; title: string };
type CollectionMembership = { collection_id: string; viewpoint_id: string };

export function SavedViews() {
  const auth = useAuthSession();
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  const [memberships, setMemberships] = useState<CollectionMembership[]>([]);
  const [submitted, setSubmitted] = useState<SubmittedViewpoint[]>([]);
  const [activeList, setActiveList] = useState("saved");
  const [newCollectionTitle, setNewCollectionTitle] = useState("");
  const [editingCollectionId, setEditingCollectionId] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingPlaceId, setPendingPlaceId] = useState("");
  const [error, setError] = useState("");
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);

  useEffect(() => {
    if (auth.status !== "signed-in") return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    async function loadSavedPlaces() {
      try {
        const [
          savedResult,
          visitResult,
          collectionResult,
          membershipResult,
          viewpoints,
        ] = await Promise.all([
          supabase
            .from("saved_viewpoints")
            .select("viewpoint_id,created_at")
            .order("created_at", { ascending: false }),
          supabase
            .from("viewpoint_visits")
            .select("viewpoint_id")
            .order("visited_at", { ascending: false }),
          supabase.from("saved_collections").select("id,title").order("title"),
          supabase
            .from("saved_collection_viewpoints")
            .select("collection_id,viewpoint_id")
            .order("created_at", { ascending: false }),
          fetchSubmittedViewpoints(),
        ]);
        if (!active) return;
        const queryError =
          savedResult.error ??
          visitResult.error ??
          collectionResult.error ??
          membershipResult.error;
        if (queryError) throw queryError;
        setSavedIds(
          (savedResult.data ?? []).map(({ viewpoint_id }) => viewpoint_id),
        );
        setVisitedIds(
          (visitResult.data ?? []).map(({ viewpoint_id }) => viewpoint_id),
        );
        setCollections(collectionResult.data ?? []);
        setMemberships(membershipResult.data ?? []);
        setSubmitted(viewpoints);
        setError("");
      } catch {
        if (active) {
          setSavedIds([]);
          setVisitedIds([]);
          setCollections([]);
          setMemberships([]);
          setSubmitted([]);
          setError("Could not load your saved places. Please try again.");
        }
      } finally {
        if (active) setLoadedForUserId(authUserId);
      }
    }
    void loadSavedPlaces();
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
        <p>Sign in to keep personal lists and track places you’ve visited.</p>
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
  const activeCollection = collections.find(({ id }) => id === activeList);
  const activeMemberships = memberships.filter(
    ({ collection_id }) => collection_id === activeList,
  );
  const activeIds =
    activeList === "saved"
      ? savedIds
      : activeList === "visited"
        ? visitedIds
        : filterPlaceIdsByMembership(savedIds, activeMemberships);
  const places = activeIds
    .map((id) => viewpoints.get(id))
    .filter((item): item is Viewpoint | SubmittedViewpoint => Boolean(item));
  const userId = auth.user.id;

  async function createCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const title = normalizeCollectionTitle(newCollectionTitle);
    if (!title.valid) {
      setError(title.message);
      return;
    }
    setPending(true);
    setError("");
    const { data, error: createError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .insert({ user_id: userId, title: title.title })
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
      setActiveList(data.id);
      setNewCollectionTitle("");
    }
    setPending(false);
  }

  async function saveCollectionTitle(collectionId: string) {
    if (pending) return;
    const title = normalizeCollectionTitle(editingTitle);
    if (!title.valid) {
      setError(title.message);
      return;
    }
    setPending(true);
    setError("");
    const { error: updateError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .update({ title: title.title })
      .eq("id", collectionId);
    if (updateError) {
      setError(
        updateError.code === "23505"
          ? "You already have a list with that title."
          : "Could not rename this list. Please try again.",
      );
    } else {
      setCollections((current) =>
        current
          .map((collection) =>
            collection.id === collectionId
              ? { ...collection, title: title.title }
              : collection,
          )
          .sort((a, b) => a.title.localeCompare(b.title)),
      );
      setEditingCollectionId("");
    }
    setPending(false);
  }

  async function deleteCollection(collectionId: string) {
    if (
      pending ||
      !window.confirm("Delete this list? Saved places will remain saved.")
    ) {
      return;
    }
    setPending(true);
    setError("");
    const { error: deleteError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .delete()
      .eq("id", collectionId);
    if (deleteError) {
      setError("Could not delete this list. Please try again.");
    } else {
      setCollections((current) =>
        current.filter(({ id }) => id !== collectionId),
      );
      setMemberships((current) =>
        current.filter(({ collection_id }) => collection_id !== collectionId),
      );
      if (activeList === collectionId) setActiveList("saved");
    }
    setPending(false);
  }

  async function removePlace(placeId: string) {
    if (pendingPlaceId) return;
    setPendingPlaceId(placeId);
    setError("");
    const supabase = createSupabaseBrowserClient();
    const result =
      activeList === "saved"
        ? await supabase
            .from("saved_viewpoints")
            .delete()
            .eq("viewpoint_id", placeId)
        : activeList === "visited"
          ? await supabase
              .from("viewpoint_visits")
              .delete()
              .eq("viewpoint_id", placeId)
          : await supabase
              .from("saved_collection_viewpoints")
              .delete()
              .eq("collection_id", activeList)
              .eq("viewpoint_id", placeId);
    if (result.error) {
      setError("Could not remove this place. Please try again.");
    } else if (activeList === "saved") {
      setSavedIds((current) => current.filter((id) => id !== placeId));
      setMemberships((current) =>
        current.filter(({ viewpoint_id }) => viewpoint_id !== placeId),
      );
    } else if (activeList === "visited") {
      setVisitedIds((current) => current.filter((id) => id !== placeId));
    } else {
      setMemberships((current) =>
        current.filter(
          (item) =>
            item.collection_id !== activeList || item.viewpoint_id !== placeId,
        ),
      );
    }
    setPendingPlaceId("");
  }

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
      <p className="saved-intro">
        Keep places for later, group them into private lists, and track your
        visits.
      </p>
      {error && (
        <p className="favorite-error" role="alert">
          {error}
        </p>
      )}
      <section className="saved-list-manager" aria-label="Your place lists">
        <div className="saved-list-tabs" role="group" aria-label="Place lists">
          <button
            className={activeList === "saved" ? "selected" : ""}
            type="button"
            aria-pressed={activeList === "saved"}
            onClick={() => setActiveList("saved")}
          >
            Saved <span>{savedIds.length}</span>
          </button>
          <button
            className={activeList === "visited" ? "selected" : ""}
            type="button"
            aria-pressed={activeList === "visited"}
            onClick={() => setActiveList("visited")}
          >
            Visited <span>{visitedIds.length}</span>
          </button>
          {collections.map((collection) => (
            <div className="saved-collection-tab" key={collection.id}>
              {editingCollectionId === collection.id ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveCollectionTitle(collection.id);
                  }}
                >
                  <input
                    aria-label="List title"
                    maxLength={40}
                    value={editingTitle}
                    onChange={(event) => setEditingTitle(event.target.value)}
                  />
                  <button type="submit" disabled={pending}>
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCollectionId("")}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <button
                    className={activeList === collection.id ? "selected" : ""}
                    type="button"
                    aria-pressed={activeList === collection.id}
                    onClick={() => setActiveList(collection.id)}
                  >
                    {collection.title}
                    <span>
                      {
                        memberships.filter(
                          ({ collection_id }) =>
                            collection_id === collection.id,
                        ).length
                      }
                    </span>
                  </button>
                  <button
                    className="saved-list-icon-button"
                    type="button"
                    aria-label={`Rename ${collection.title}`}
                    onClick={() => {
                      setEditingCollectionId(collection.id);
                      setEditingTitle(collection.title);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="saved-list-icon-button"
                    type="button"
                    aria-label={`Delete ${collection.title}`}
                    onClick={() => void deleteCollection(collection.id)}
                    disabled={pending}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        <form className="saved-create-list" onSubmit={createCollection}>
          <label htmlFor="saved-new-list">New list</label>
          <input
            id="saved-new-list"
            value={newCollectionTitle}
            onChange={(event) => setNewCollectionTitle(event.target.value)}
            maxLength={40}
            placeholder="e.g. Trips, Visited someday"
            disabled={pending}
          />
          <button
            className="favorite-button"
            type="submit"
            disabled={pending || !newCollectionTitle.trim()}
          >
            <ListPlus size={16} aria-hidden="true" /> Create list
          </button>
        </form>
      </section>
      <h2 className="saved-active-title">
        {activeList === "saved"
          ? "Saved places"
          : activeList === "visited"
            ? "Places you’ve visited"
            : (activeCollection?.title ?? "Saved places")}
      </h2>
      {!error && places.length === 0 ? (
        <div className="saved-empty">
          {activeList === "visited" ? (
            <Check size={22} aria-hidden="true" />
          ) : (
            <Bookmark size={22} aria-hidden="true" />
          )}
          <h2>
            {activeList === "visited"
              ? "No visits marked yet"
              : activeCollection
                ? "This list is empty"
                : "No saved places yet"}
          </h2>
          <p>
            {activeList === "visited"
              ? "Mark a place as visited from its detail page."
              : activeCollection
                ? "Add a saved place to this list from its detail page."
                : "Explore the map and save viewpoints you want to come back to."}
          </p>
          <Link className="favorite-button" href="/map">
            Explore the map
          </Link>
        </div>
      ) : (
        <div className="saved-grid">
          {places.map((viewpoint) => (
            <article className="saved-card" key={viewpoint.id}>
              <Link
                className="saved-card-link"
                href={`/viewpoints/${encodeURIComponent(viewpoint.id)}`}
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
              <button
                className="saved-remove-button"
                type="button"
                onClick={() => void removePlace(viewpoint.id)}
                disabled={Boolean(pendingPlaceId)}
              >
                {pendingPlaceId === viewpoint.id ? "Removing…" : "Remove"}
              </button>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
