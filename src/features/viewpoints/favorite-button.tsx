/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/favorite-button.tsx
 * Description: Client component with Save, Mark visited, list checkboxes and a create-list form for one viewpoint, backed by Supabase; shows a login link when signed out.
 * Inputs: viewpointId prop, the signed-in session from useAuthSession, and Supabase reads and writes.
 * Outputs: Renders the controls; on interaction writes saved_viewpoints, viewpoint_visits, saved_collections and saved_collection_viewpoints rows and updates local state.
 * Author: Lily Tran
 * Collaborators: Aiman Boullaouz, Audrey Facer
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Check, ListPlus } from "lucide-react";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { normalizeCollectionTitle } from "@/features/viewpoints/saved-places";

// Shape of a saved collection row: its id and the title shown in the list picker
type SavedCollection = { id: string; title: string };

// Block: Save, visited and list controls for one viewpoint; loads saved state and handles writes
export function FavoriteButton({ viewpointId }: { viewpointId: string }) {
  // Auth state for the current user; drives whether the controls are shown at all
  const auth = useAuthSession();
  // Id of the signed-in user, or null when nobody is signed in
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  // Whether this viewpoint is in the user's saved places
  const [saved, setSaved] = useState(false);
  // Whether the user has marked this viewpoint as visited
  const [visited, setVisited] = useState(false);
  // Collections the user owns, loaded for the list picker
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  // Ids of the collections that already contain this viewpoint, used for checkbox state
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  // Key of user and viewpoint whose data finished loading; guards against showing stale state
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);
  // True while a save, visit or list write is in flight, which disables the buttons
  const [pending, setPending] = useState(false);
  // Id of the collection whose checkbox is being written, so only one list change runs at a time
  const [pendingCollectionId, setPendingCollectionId] = useState("");
  // Title typed into the create-a-list input
  const [newCollectionTitle, setNewCollectionTitle] = useState("");
  // Last error message shown to the user, empty when there is none
  const [error, setError] = useState("");

  // Block: On sign-in or viewpoint change, load saved, visited, lists and memberships in parallel
  useEffect(() => {
    // Skip loading for signed-out users; the signed-out UI needs no personal data
    if (auth.status !== "signed-in") return;
    // active flips off on cleanup so a slow response for an old viewpoint cannot overwrite state
    let active = true;
    // Browser Supabase client used for all reads in this effect
    const supabase = createSupabaseBrowserClient();
    // Key combining user and viewpoint, stored with the loaded data to match it later
    const dataKey = `${authUserId}:${viewpointId}`;

    // Async loader kept inside the effect so it can use await
    async function loadPersonalPlaceData() {
      // Wrap the whole load so any failure falls into the catch and shows a message
      try {
        // Run the four reads in parallel; none depends on another's result
        const [
          savedResult,
          visitedResult,
          collectionsResult,
          membershipResult,
        ] = await Promise.all([
          // Is this viewpoint saved; maybeSingle returns null instead of an error when no row exists
          supabase
            .from("saved_viewpoints")
            .select("viewpoint_id")
            .eq("viewpoint_id", viewpointId)
            .maybeSingle(),
          // Same single-row check for the visited flag
          supabase
            .from("viewpoint_visits")
            .select("viewpoint_id")
            .eq("viewpoint_id", viewpointId)
            .maybeSingle(),
          // All of the user's list titles, sorted for the list picker
          supabase.from("saved_collections").select("id,title").order("title"),
          // Which of the user's lists already contain this viewpoint
          supabase
            .from("saved_collection_viewpoints")
            .select("collection_id")
            .eq("viewpoint_id", viewpointId),
        ]);
        // Stop here if the effect was cleaned up, so no stale results are applied
        if (!active) return;
        // Use the first error among the four queries; any failure fails the whole load
        const loadError =
          savedResult.error ??
          visitedResult.error ??
          collectionsResult.error ??
          membershipResult.error;
        // Throw into the catch below so a partial result is never shown
        if (loadError) throw loadError;
        // Apply the saved flag, coerced to a boolean for the UI
        setSaved(Boolean(savedResult.data));
        // Apply the visited flag the same way
        setVisited(Boolean(visitedResult.data));
        // Store the collection list, or an empty list when the query returned nothing
        setCollections(collectionsResult.data ?? []);
        // Store the ids of lists that contain this viewpoint for the checkbox state
        setCollectionIds(
          // Map membership rows to their collection id values
          (membershipResult.data ?? []).map(
            ({ collection_id }) => collection_id,
          ),
        );
        // Clear any earlier error now that the load succeeded
        setError("");
      } catch {
        if (!active) return;
        // Load failed: tell the user the place lists could not load and that they can retry
        setError("Could not load your place lists. Please try again.");
        // Clear personal state on failure so the controls show the unsaved defaults
        setSaved(false);
        setVisited(false);
        setCollections([]);
        setCollectionIds([]);
      } finally {
        // Mark the data as loaded for this user and viewpoint, enabling the controls
        if (active) setLoadedForUserId(dataKey);
      }
    }

    // Start the async load without waiting; void discards the returned promise
    void loadPersonalPlaceData();
    // Cleanup when the viewpoint or user changes: mark this effect run as stale
    return () => {
      active = false;
    };
  }, [auth.status, authUserId, viewpointId]);

  // Auth still resolving or failed: render nothing so the control does not flash
  if (auth.status === "loading" || auth.status === "error") return null;
  // Signed-out visitors see a link to log in instead of the controls
  if (auth.status === "signed-out") {
    return (
      // Block: Signed-out view: a sign-in link that returns to this viewpoint, with a short note
      <div className="favorite-control">
        <Link
          className="favorite-button"
          // Login link carries the current viewpoint path so the user returns here after signing in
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

  // Id of the signed-in user, used as user_id on inserted rows
  const userId = auth.user.id;
  // Same key as the loading effect, to check that loaded state belongs to this user and viewpoint
  const dataKey = `${authUserId}:${viewpointId}`;
  // True once the personal data for this user and viewpoint has loaded
  const isLoaded = loadedForUserId === dataKey;
  // Saved flag is trusted only after load, so the button does not show a stale state
  const isSaved = isLoaded && saved;
  // Visited flag gated by the same load check
  const isVisited = isLoaded && visited;

  // Block: Toggles the saved state: inserts a saved row when saving, deletes it when unsaving
  async function toggleSaved() {
    // Ignore clicks while a write is in flight or before the data has loaded
    if (pending || !isLoaded) return;
    // Lock the buttons while the write runs
    setPending(true);
    // Clear any previous error before trying the new write
    setError("");
    // Compute the target state from the current saved flag
    const nextSaved = !saved;
    // Fresh Supabase client for this write
    const supabase = createSupabaseBrowserClient();
    // Choose insert or delete based on the target state
    const result = nextSaved
      // Insert a saved row for this user and viewpoint
      ? await supabase
          .from("saved_viewpoints")
          .insert({ user_id: userId, viewpoint_id: viewpointId })
      // Unsave deletes the saved row for this viewpoint
      : await supabase
          .from("saved_viewpoints")
          .delete()
          .eq("viewpoint_id", viewpointId);
    // A failed write shows a generic message and leaves the saved state unchanged
    if (result.error) {
      setError("Could not update your saved places. Please try again.");
    } else {
      // Record the new saved state after the write succeeded
      setSaved(nextSaved);
      // Unsaving resets the local list checkboxes so they match the cleared saved state
      if (!nextSaved) setCollectionIds([]);
    }
    // Release the buttons whether the write succeeded or failed
    setPending(false);
  }

  // Block: Toggles the visited state with a delete or insert on the viewpoint_visits table
  async function toggleVisited() {
    // Ignore clicks while busy or before data loads
    if (pending || !isLoaded) return;
    // Lock the buttons for the duration of the write
    setPending(true);
    setError("");
    // Visited state decides whether to delete the visit row or insert one
    const result = visited
      // Remove the visit row when already visited, so the mark is undone
      ? await createSupabaseBrowserClient()
          .from("viewpoint_visits")
          .delete()
          .eq("viewpoint_id", viewpointId)
      // Otherwise insert a visit row to mark this viewpoint as visited
      : await createSupabaseBrowserClient()
          .from("viewpoint_visits")
          .insert({ user_id: userId, viewpoint_id: viewpointId });
    // On failure show a message and keep the current visited state
    if (result.error) {
      setError("Could not update your visit status. Please try again.");
    } else {
      // Flip the visited flag on success
      setVisited(!visited);
    }
    // Release the buttons after the write
    setPending(false);
  }

  // Block: Adds or removes this viewpoint from one list; saves the place first if it is not yet saved
  async function toggleCollection(collectionId: string, checked: boolean) {
    // Only one list write at a time, so checkbox changes do not race
    if (pendingCollectionId) return;
    // Mark this list's checkbox as pending, which disables the others
    setPendingCollectionId(collectionId);
    // Clear any previous error before the write
    setError("");
    // Fresh Supabase client for this write
    const supabase = createSupabaseBrowserClient();
    // Holds the result of whichever branch below runs
    let result;
    // Checking the box adds the place to the list
    if (checked) {
      if (!saved) {
        // Place is not saved yet: save it first, since list membership requires a saved place
        const saveResult = await supabase
          .from("saved_viewpoints")
          .insert({ user_id: userId, viewpoint_id: viewpointId });
        // Stop the whole action if saving the place failed
        if (saveResult.error) {
          // Show a message that the place itself could not be saved
          setError("Could not save this place. Please try again.");
          // Clear the pending lock before leaving the function
          setPendingCollectionId("");
          return;
        }
        // Reflect the newly saved state locally
        setSaved(true);
      }
      // Insert the membership row linking this user, list and viewpoint
      result = await supabase.from("saved_collection_viewpoints").insert({
        user_id: userId,
        collection_id: collectionId,
        viewpoint_id: viewpointId,
      });
    } else {
      // Unchecking deletes only this list membership row, leaving the saved place alone
      result = await supabase
        .from("saved_collection_viewpoints")
        .delete()
        .eq("collection_id", collectionId)
        .eq("viewpoint_id", viewpointId);
    }
    // Check whether the list write failed
    if (result.error) {
      // Keep the checkbox unchanged and tell the user the list update failed
      setError("Could not update this list. Please try again.");
    } else {
      // Local membership list follows the checkbox, so the UI updates without refetching
      setCollectionIds((current) =>
        checked
          ? [...current, collectionId]
          : current.filter((id) => id !== collectionId),
      );
    }
    // Release the checkbox lock
    setPendingCollectionId("");
  }

  // Block: Creates a new named list for the user after validating the title
  async function createCollection(event: FormEvent<HTMLFormElement>) {
    // Stop the browser from reloading the page when the form submits
    event.preventDefault();
    // Ignore submit while another write is running
    if (pending) return;
    // Validate and normalize the typed title, using the same rules as the shared helper
    const result = normalizeCollectionTitle(newCollectionTitle);
    // Invalid titles never reach the database; the helper supplies the reason
    if (!result.valid) {
      setError(result.message);
      return;
    }
    // Lock the form while the insert is in flight
    setPending(true);
    // Clear the previous form error before the request
    setError("");
    const { data, error: createError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      // Insert the list for this user using the normalized title
      .insert({ user_id: userId, title: result.title })
      // Ask for the new row back with its generated id and title
      .select("id,title")
      // Single returns the one inserted row, so data holds the new list
      .single();
    if (createError) {
      setError(
        // 23505 is the Postgres unique violation, meaning the user already has a list with this title
        createError.code === "23505"
          ? "You already have a list with that title."
          // Any other failure gets a generic retry message
          : "Could not create your list. Please try again.",
      );
    // Only add to local state when a row came back
    } else if (data) {
      // Append the new list and keep the picker sorted by title
      setCollections((current) =>
        [...current, data].sort((a, b) => a.title.localeCompare(b.title)),
      );
      // Clear the input after a successful create
      setNewCollectionTitle("");
    }
    // Release the form lock
    setPending(false);
  }

  return (
    // Block: Rendered controls: Save and Visited buttons, list checkboxes, create-list form, status
    <div className="favorite-control">
      {/* Action row holds the Save and Mark visited buttons side by side */}
      <div className="saved-place-actions">
        <button
          className="favorite-button"
          type="button"
          onClick={toggleSaved}
          // Disabled during any write or before personal data loads, so clicks cannot race the load
          disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          // aria-pressed exposes the saved state to assistive tech
          aria-pressed={isSaved}
        >
          {/* Filled bookmark when saved, outline bookmark otherwise */}
          {isSaved ? (
            <BookmarkCheck size={16} aria-hidden="true" />
          ) : (
            <Bookmark size={16} aria-hidden="true" />
          )}
          {/* Show Saving while the save write runs, but not during a list write */}
          {pending && !pendingCollectionId
            ? "Saving…"
            // Label reads Saved once the place is saved, otherwise Save place
            : isSaved
              ? "Saved"
              : "Save place"}
        </button>
        <button
          // Adds the visited highlight class when the place is marked visited
          className={`favorite-button${isVisited ? " saved-place-visited" : ""}`}
          type="button"
          onClick={toggleVisited}
          // Same busy lock as the save button, so the writes run one at a time
          disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          // aria-pressed mirrors the visited state for assistive tech
          aria-pressed={isVisited}
        >
          {/* Check icon shown only for places marked visited */}
          {isVisited && <Check size={16} aria-hidden="true" />}
          {isVisited ? "Visited" : "Mark visited"}
        </button>
      </div>
      {/* List picker appears only after data loads and when the user has at least one list */}
      {isLoaded && collections.length > 0 && (
        // Fieldset groups the list checkboxes under one legend
        <fieldset className="place-collection-list" disabled={!isLoaded}>
          <legend>Add to a list</legend>
          {/* One checkbox per list; checked state comes from the membership ids */}
          {collections.map((collection) => (
            // Label wraps its input so the whole row is clickable
            <label key={collection.id}>
              <input
                type="checkbox"
                // Checked when this viewpoint is already in the list
                checked={collectionIds.includes(collection.id)}
                // Disabled while another list write is running
                disabled={Boolean(pendingCollectionId)}
                // onChange passes the new checked value to the toggle; void drops the returned promise
                onChange={(event) =>
                  void toggleCollection(collection.id, event.target.checked)
                }
              />
              <span>{collection.title}</span>
            </label>
          ))}
        </fieldset>
      )}
      {/* Form for creating a new list, submitted with Enter or the Create button */}
      <form className="new-place-collection" onSubmit={createCollection}>
        {/* Visible label tied to the input by the matching id */}
        <label htmlFor={`new-collection-${viewpointId}`}>Create a list</label>
        <div>
          <input
            id={`new-collection-${viewpointId}`}
            // Controlled input: its value is the new-list title state
            value={newCollectionTitle}
            // Keep the title state in sync with every keystroke
            onChange={(event) => setNewCollectionTitle(event.target.value)}
            // Limit the title to 40 characters in the input itself
            maxLength={40}
            placeholder="e.g. Weekend trips"
            // Input locked during any write or before data loads
            disabled={pending || Boolean(pendingCollectionId) || !isLoaded}
          />
          <button
            className="favorite-button"
            type="submit"
            // Create is disabled while busy or when the title is blank after trimming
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
      {/* Loading hint while this viewpoint's personal data is still arriving */}
      {!isLoaded && (
        <span className="saved-place-note">Loading your lists…</span>
      )}
      {/* Error status region, announced to screen readers when a write or load fails */}
      {isLoaded && error && (
        <span className="favorite-error" role="status">
          {error}
        </span>
      )}
    </div>
  // Return the control block to the page
  );
}
