/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/saved-views.tsx
 * Description: Saved places page for signed-in users, with Saved and Visited tabs plus custom lists that can be created, renamed, deleted, and have places removed.
 * Inputs: Signed-in user from useAuthSession; saved, visited, list and membership rows and submitted viewpoints from Supabase and the viewpoint store; form input from the user.
 * Outputs: Renders the saved views page; writes list and membership changes and deletes saved or visited rows in Supabase, and updates local state.
 * Author: Lily Tran
 * Collaborators: Aiman Boullaouz, Audrey Facer
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

// Directive: runs in the browser because the page reads the signed-in user's own data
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
import type { Viewpoint } from "@/lib/mock-viewpoints";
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

// Block: shape of one custom list row (id and title) from the saved_collections table
type SavedCollection = { id: string; title: string };
// Block: one membership row linking a custom list to a viewpoint id
type CollectionMembership = { collection_id: string; viewpoint_id: string };

// Block: saved places page; tabs for saved, visited and custom lists, all loaded per user
export function SavedViews() {
  // Auth state from the shared session hook
  const auth = useAuthSession();
  // User id when signed in, null otherwise; ties loaded data to the right account
  const authUserId = auth.status === "signed-in" ? auth.user.id : null;
  // Saved viewpoint ids for the user, newest first
  const [savedIds, setSavedIds] = useState<string[]>([]);
  // Visited viewpoint ids, most recent visit first
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  // The user's custom lists
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  // Membership rows linking custom lists to viewpoints
  const [memberships, setMemberships] = useState<CollectionMembership[]>([]);
  // Viewpoints the user submitted, which also appear as places
  const [submitted, setSubmitted] = useState<SubmittedViewpoint[]>([]);
  // Selected tab: "saved", "visited", or a collection id
  const [activeList, setActiveList] = useState("saved");
  // Draft title typed into the new list form
  const [newCollectionTitle, setNewCollectionTitle] = useState("");
  // Id of the list being renamed; empty when no rename is open
  const [editingCollectionId, setEditingCollectionId] = useState("");
  // Draft title while a list is being renamed
  const [editingTitle, setEditingTitle] = useState("");
  // True while a list or membership write is in flight, to block repeat actions
  const [pending, setPending] = useState(false);
  // Id of the place whose Remove button was pressed, so only that button shows progress
  const [pendingPlaceId, setPendingPlaceId] = useState("");
  // Error message shown at the top of the page
  const [error, setError] = useState("");
  // User id the data was loaded for; the page waits until this matches the signed-in user
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);

  // Block: effect that loads all saved data for the signed-in user, re-running when the user changes
  useEffect(() => {
    // Nothing to load when signed out; the page shows the sign-in prompt instead
    if (auth.status !== "signed-in") return;
    // Stale-guard flag so an old load cannot overwrite newer state after a user change
    let active = true;
    // One browser Supabase client shared by every query in this load
    const supabase = createSupabaseBrowserClient();
    // Async loader, defined inside the effect so it can read the active flag
    async function loadSavedPlaces() {
      try {
        // Block: runs all six queries in parallel; the page renders once every one has finished
        const [
          savedResult,
          visitResult,
          collectionResult,
          membershipResult,
          viewpoints,
        ] = await Promise.all([
          // Saved places, newest first by when they were saved
          supabase
            .from("saved_viewpoints")
            .select("viewpoint_id,created_at")
            .order("created_at", { ascending: false }),
          // Visit rows, newest first, used for the Visited tab
          supabase
            .from("viewpoint_visits")
            .select("viewpoint_id")
            .order("visited_at", { ascending: false }),
          // Collection names sorted alphabetically for the tab bar
          supabase.from("saved_collections").select("id,title").order("title"),
          // Membership rows, newest first, linking places to custom lists
          supabase
            .from("saved_collection_viewpoints")
            .select("collection_id,viewpoint_id")
            .order("created_at", { ascending: false }),
          // Submitted viewpoints come from the app's own store, not from the saved tables
          fetchSubmittedViewpoints(),
        ]);
        // Stop if the user changed or the page unmounted while the queries were running
        if (!active) return;
        // Pick the first error from the four Supabase queries, if any failed
        const queryError =
          savedResult.error ??
          visitResult.error ??
          collectionResult.error ??
          membershipResult.error;
        // Throw on any query error so the catch block shows one message and clears all data
        if (queryError) throw queryError;
        // Store saved ids from the result, or an empty list when the query returned no data
        setSavedIds(
          (savedResult.data ?? []).map(({ viewpoint_id }) => viewpoint_id),
        );
        // Visited ids are stored the same way
        setVisitedIds(
          (visitResult.data ?? []).map(({ viewpoint_id }) => viewpoint_id),
        );
        // Store the custom lists for the tab bar
        setCollections(collectionResult.data ?? []);
        // Store the membership rows used for counts and list contents
        setMemberships(membershipResult.data ?? []);
        // Store the submitted viewpoints as places
        setSubmitted(viewpoints);
        // Clear any earlier error after a successful load
        setError("");
      // On any failure, clear everything so no stale or partial lists remain on screen
      } catch {
        if (active) {
          setSavedIds([]);
          setVisitedIds([]);
          setCollections([]);
          setMemberships([]);
          setSubmitted([]);
          // Error text when loading fails; the user can reload the page to try again
          setError("Could not load your saved places. Please try again.");
        }
      // Finally runs whether or not the load worked, so the page leaves its loading state
      } finally {
        // Record which user the data belongs to, so the page knows the load finished for them
        if (active) setLoadedForUserId(authUserId);
      }
    }
    // Start the load as soon as the effect runs
    void loadSavedPlaces();
    // Cleanup marks this load as stale when the user changes or the page unmounts
    return () => {
      active = false;
    };
  // Reload when the auth status or user id changes, such as on sign-in or sign-out
  }, [auth.status, authUserId]);

  // Block: loading placeholder shown while the session resolves or the saved data is still loading
  if (
    // Auth is still resolving, so show a loading state instead of the wrong branch
    auth.status === "loading" ||
    // Signed in but the data is for another user or not loaded yet, so keep waiting
    (auth.status === "signed-in" && loadedForUserId !== authUserId)
  ) {
    return (
      // aria-busy tells assistive technology that the region is still updating
      <main className="saved-shell" aria-busy="true">
        <p className="eyebrow">Your places</p>
        <h1>Saved views</h1>
        {/* Status text announced to screen readers while the page loads */}
        <p role="status">Loading your saved places…</p>
      </main>
    );
  }

  // Block: signed-out view with a sign-in prompt, since saved places need an account
  if (auth.status !== "signed-in") {
    return (
      <main className="saved-shell">
        {/* Back link to the map from the signed-out view */}
        <Link className="upload-back" href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
        <p className="eyebrow">Your places</p>
        <h1>Saved views</h1>
        {/* Explains what signing in unlocks */}
        <p>Sign in to keep personal lists and track places you’ve visited.</p>
        {/* Sends the user to the login page and returns them to the saved page afterwards */}
        <Link className="favorite-button" href="/login?next=%2Fsaved">
          Sign in to continue
        </Link>
      </main>
    );
  }

  // Block: map from viewpoint id to viewpoint, used to turn saved ids into place cards
  const viewpoints = new Map<string, Viewpoint | SubmittedViewpoint>([
    // Submitted viewpoints keyed by id, so saved ids can be resolved into cards
    ...submitted.map((viewpoint) => [viewpoint.id, viewpoint] as const),
  ]);
  // Find the selected custom list; undefined when a built-in tab is selected
  const activeCollection = collections.find(({ id }) => id === activeList);
  // Membership rows for the selected custom list only
  const activeMemberships = memberships.filter(
    ({ collection_id }) => collection_id === activeList,
  );
  // Block: picks the ids the active tab shows: all saved, all visited, or saved places in one list
  const activeIds =
    // Saved tab shows every saved id
    activeList === "saved"
      ? savedIds
      // Visited tab shows every visited id
      : activeList === "visited"
        ? visitedIds
        // Custom list shows the saved places that also belong to that list, keeping the saved order
        : filterPlaceIdsByMembership(savedIds, activeMemberships);
  // Turn ids into full place records, dropping any id with no matching viewpoint
  const places = activeIds
    .map((id) => viewpoints.get(id))
    // Type guard keeps only the ids that resolved to a real place
    .filter((item): item is Viewpoint | SubmittedViewpoint => Boolean(item));
  // Current user id, narrowed for the write handlers below
  const userId = auth.user.id;

  // Block: creates a custom list after validating the title, and reports duplicate names
  async function createCollection(event: FormEvent<HTMLFormElement>) {
    // Stop the browser's form post, then run the insert in code
    event.preventDefault();
    // Ignore repeat submits while a write is in progress
    if (pending) return;
    // Validate the trimmed title with the shared rule before sending it
    const title = normalizeCollectionTitle(newCollectionTitle);
    // Show the validation message and stop without calling the database
    if (!title.valid) {
      setError(title.message);
      return;
    }
    // Lock the form and clear old errors before the insert
    setPending(true);
    setError("");
    // Insert the new list row for this user and read back its id and title
    const { data, error: createError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .insert({ user_id: userId, title: title.title })
      .select("id,title")
      .single();
    // Insert failed; the error code decides which message the user sees
    if (createError) {
      setError(
        // Error code 23505 is a unique violation, meaning a list with this title already exists
        createError.code === "23505"
          ? "You already have a list with that title."
          : "Could not create your list. Please try again.",
      );
    // On success, add the new list to state and keep the tab bar in alphabetical order
    } else if (data) {
      // Insert the new list and sort by title, matching the order of the initial load
      setCollections((current) =>
        [...current, data].sort((a, b) => a.title.localeCompare(b.title)),
      );
      // Open the new list straight away
      setActiveList(data.id);
      // Clear the new list input after a successful create
      setNewCollectionTitle("");
    }
    // Release the form lock whether or not the insert worked
    setPending(false);
  }

  // Block: renames a list with the same validation and duplicate-name handling as create
  async function saveCollectionTitle(collectionId: string) {
    // Ignore repeat submits while a write is in progress
    if (pending) return;
    // Validate the edited title before sending it
    const title = normalizeCollectionTitle(editingTitle);
    // Reject an invalid edited title before any database call
    if (!title.valid) {
      setError(title.message);
      return;
    }
    // Lock the form while the update runs
    setPending(true);
    setError("");
    // Write the new title for this list id
    const { error: updateError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .update({ title: title.title })
      .eq("id", collectionId);
    // Update failed; check the error code before showing a message
    if (updateError) {
      // Duplicate names get their own message; any other failure gets the generic rename error
      setError(
        // Error code 23505 is a unique violation, so a duplicate title is detected here
        updateError.code === "23505"
          ? "You already have a list with that title."
          : "Could not rename this list. Please try again.",
      );
    // On success, update the title in state and re-sort the tab bar
    } else {
      // Replace the renamed list in state
      setCollections((current) =>
        current
          .map((collection) =>
            collection.id === collectionId
              ? { ...collection, title: title.title }
              : collection,
          )
          // Keep the tab bar in alphabetical order after the rename
          .sort((a, b) => a.title.localeCompare(b.title)),
      );
      // Close the inline rename form
      setEditingCollectionId("");
    }
    // Release the form lock
    setPending(false);
  }

  // Block: deletes a custom list after confirmation; the saved places themselves are kept
  async function deleteCollection(collectionId: string) {
    // Stop if a write is running, and do nothing unless the user confirms the delete
    if (
      // Browser confirm dialog; the list is deleted only if the user clicks OK
      pending ||
      // Message says the places stay saved, which matches what this delete does
      !window.confirm("Delete this list? Saved places will remain saved.")
    ) {
      return;
    }
    // Lock the form and clear old errors before deleting
    setPending(true);
    setError("");
    // Delete the list by id; the saved places table is not touched by this query
    const { error: deleteError } = await createSupabaseBrowserClient()
      .from("saved_collections")
      .delete()
      .eq("id", collectionId);
    // Show a generic error if the delete failed
    if (deleteError) {
      setError("Could not delete this list. Please try again.");
    } else {
      // On success, drop the list from state
      setCollections((current) =>
        // Remove the deleted list from the tab bar
        current.filter(({ id }) => id !== collectionId),
      );
      // Drop its membership rows too, so counts and list contents update without a reload
      setMemberships((current) =>
        current.filter(({ collection_id }) => collection_id !== collectionId),
      );
      // If the deleted list was the open tab, fall back to the Saved tab
      if (activeList === collectionId) setActiveList("saved");
    }
    // Release the form lock
    setPending(false);
  }

  // Block: removes one place from the active tab; only the active tab's record is affected
  async function removePlace(placeId: string) {
    // Ignore the click if another remove is already running
    if (pendingPlaceId) return;
    // Mark this place as the one being removed, so its button shows progress
    setPendingPlaceId(placeId);
    setError("");
    // Choose the delete query for the active tab, since each tab stores places in a different table
    const supabase = createSupabaseBrowserClient();
    const result =
      // Saved tab deletes the saved_viewpoints row for this place
      activeList === "saved"
        ? await supabase
            .from("saved_viewpoints")
            .delete()
            .eq("viewpoint_id", placeId)
        // Visited tab deletes the visit records for this place
        : activeList === "visited"
          ? await supabase
              .from("viewpoint_visits")
              .delete()
              .eq("viewpoint_id", placeId)
          // Custom list deletes only this place's membership in this list, not the saved place itself
          : await supabase
              .from("saved_collection_viewpoints")
              .delete()
              .eq("collection_id", activeList)
              .eq("viewpoint_id", placeId);
    // Show a generic message if the delete failed; local state is left unchanged
    if (result.error) {
      setError("Could not remove this place. Please try again.");
    // Saved tab: drop the place from the saved ids so its card disappears at once
    } else if (activeList === "saved") {
      setSavedIds((current) => current.filter((id) => id !== placeId));
      // Local state also drops the place's list memberships, though only the saved row was deleted
      setMemberships((current) =>
        current.filter(({ viewpoint_id }) => viewpoint_id !== placeId),
      );
    // Visited tab: drop the place from the visited ids in state
    } else if (activeList === "visited") {
      setVisitedIds((current) => current.filter((id) => id !== placeId));
    // Custom list: remove only the matching membership from state, leaving other lists alone
    } else {
      setMemberships((current) =>
        current.filter(
          // Keep every membership except this list and place pair
          (item) =>
            item.collection_id !== activeList || item.viewpoint_id !== placeId,
        ),
      );
    }
    // Clear the pending marker so the Remove button returns to its normal label
    setPendingPlaceId("");
  }

  // Block: page JSX; header, tabs with counts, rename and delete controls, create form, place grid
  return (
    // Outer page container for the saved views layout
    <main className="saved-shell">
      {/* Top bar with the wordmark and a link back to the map */}
      <header className="detail-header">
        {/* Brand link to the map, labelled for screen readers */}
        <Link className="wordmark" href="/" aria-label="ViewFinder map">
          <span className="brand-mark" aria-hidden="true">
            <MapPin size={14} strokeWidth={1.7} />
          </span>
          <span>viewfinder</span>
        </Link>
        {/* Back link to the map from the page header */}
        <Link className="upload-back" href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
      </header>
      {/* Eyebrow label above the page heading */}
      <p className="eyebrow">Your places</p>
      <h1>Saved views</h1>
      {/* Short intro describing the lists and visit tracking */}
      <p className="saved-intro">
        Keep places for later, group them into private lists, and track your
        visits.
      </p>
      {/* Page-level error message above the list manager, announced as an alert */}
      {error && (
        <p className="favorite-error" role="alert">
          {error}
        </p>
      )}
      {/* Block: list manager with the tab buttons and the new list form */}
      <section className="saved-list-manager" aria-label="Your place lists">
        {/* Tab group; each button selects which list the grid below shows */}
        <div className="saved-list-tabs" role="group" aria-label="Place lists">
          {/* Saved tab button; selected when the active list is saved */}
          <button
            className={activeList === "saved" ? "selected" : ""}
            type="button"
            aria-pressed={activeList === "saved"}
            onClick={() => setActiveList("saved")}
          >
            {/* Number of saved places shown beside the Saved label */}
            Saved <span>{savedIds.length}</span>
          </button>
          {/* Visited tab button; selected when the active list is visited */}
          <button
            className={activeList === "visited" ? "selected" : ""}
            type="button"
            aria-pressed={activeList === "visited"}
            onClick={() => setActiveList("visited")}
          >
            {/* Number of visited places shown beside the Visited label */}
            Visited <span>{visitedIds.length}</span>
          </button>
          {/* One tab per custom list, each with its own rename and delete controls */}
          {collections.map((collection) => (
            // Wrapper for one custom list's tab and icon buttons, keyed by collection id
            <div className="saved-collection-tab" key={collection.id}>
              {/* While this list is being renamed, show the inline rename form instead of the tab */}
              {editingCollectionId === collection.id ? (
                // Rename form; submitting saves the edited title
                <form
                  // Stop the default form post and run the save in code
                  onSubmit={(event) => {
                    event.preventDefault();
                    // Run the save; void discards the promise because errors are shown through state
                    void saveCollectionTitle(collection.id);
                  }}
                >
                  {/* Title input for the rename, capped at 40 characters like the create form */}
                  <input
                    aria-label="List title"
                    // Same 40 character limit for renamed titles
                    maxLength={40}
                    value={editingTitle}
                    // Keep the typed title in the rename draft state
                    onChange={(event) => setEditingTitle(event.target.value)}
                  />
                  {/* Save button, disabled while any write is in progress */}
                  <button type="submit" disabled={pending}>
                    Save
                  </button>
                  {/* Cancel closes the rename form without saving anything */}
                  <button
                    type="button"
                    // Clear the editing id to close the rename form
                    onClick={() => setEditingCollectionId("")}
                  >
                    Cancel
                  </button>
                </form>
              // Block: normal tab button with its count, plus the rename and delete icon buttons
              ) : (
                <>
                  <button
                    // Tab is marked selected when this list is the active one
                    className={activeList === collection.id ? "selected" : ""}
                    type="button"
                    // aria-pressed gives screen readers the same selected state
                    aria-pressed={activeList === collection.id}
                    // Switch the grid to this list's places
                    onClick={() => setActiveList(collection.id)}
                  >
                    {/* Tab label is the list title */}
                    {collection.title}
                    <span>
                      {/* Number of places in this list, counted from the membership rows */}
                      {
                        memberships.filter(
                          ({ collection_id }) =>
                            collection_id === collection.id,
                        ).length
                      }
                    </span>
                  </button>
                  {/* Icon button that opens the rename form for this list */}
                  <button
                    className="saved-list-icon-button"
                    type="button"
                    // Accessible name for the rename icon, since the icon has no text of its own
                    aria-label={`Rename ${collection.title}`}
                    // Open rename mode for this list and prefill the draft with its current title
                    onClick={() => {
                      setEditingCollectionId(collection.id);
                      setEditingTitle(collection.title);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  {/* Icon button that deletes this list after confirmation */}
                  <button
                    className="saved-list-icon-button"
                    type="button"
                    // Accessible name for the delete icon, which names the list it deletes
                    aria-label={`Delete ${collection.title}`}
                    // Run the delete; void discards the promise because errors are shown through state
                    onClick={() => void deleteCollection(collection.id)}
                    // Disabled while any write is in progress
                    disabled={pending}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        {/* Block: new list form with a label, an input capped at 40 characters, and a create button */}
        <form className="saved-create-list" onSubmit={createCollection}>
          {/* Label for the new list input */}
          <label htmlFor="saved-new-list">New list</label>
          {/* Input for the new list title, bound to its draft state */}
          <input
            id="saved-new-list"
            value={newCollectionTitle}
            onChange={(event) => setNewCollectionTitle(event.target.value)}
            // Input limit matches the shared 40 character title rule
            maxLength={40}
            // Example names shown as placeholder text
            placeholder="e.g. Trips, Visited someday"
            // Input is locked while a write is in progress
            disabled={pending}
          />
          {/* Create button; disabled while pending or when the trimmed title is empty */}
          <button
            className="favorite-button"
            type="submit"
            // Disabled until something other than spaces has been typed
            disabled={pending || !newCollectionTitle.trim()}
          >
            <ListPlus size={16} aria-hidden="true" /> Create list
          </button>
        </form>
      </section>
      {/* Heading above the grid; names the active tab, or the list title for a custom list */}
      <h2 className="saved-active-title">
        {/* Pick the heading text: fixed names for built-in tabs, otherwise the list's title */}
        {activeList === "saved"
          ? "Saved places"
          : activeList === "visited"
            ? "Places you’ve visited"
            : (activeCollection?.title ?? "Saved places")}
      </h2>
      {/* Show the empty state only when there is no error and no places in the active tab */}
      {!error && places.length === 0 ? (
        // Empty state card for the current tab, with a matching icon and message
        <div className="saved-empty">
          {/* Visited has its own check icon; the other tabs use the bookmark icon */}
          {activeList === "visited" ? (
            <Check size={22} aria-hidden="true" />
          ) : (
            <Bookmark size={22} aria-hidden="true" />
          )}
          {/* Empty state headline, worded for the visited tab, a custom list, or the saved tab */}
          <h2>
            {activeList === "visited"
              ? "No visits marked yet"
              : activeCollection
                ? "This list is empty"
                : "No saved places yet"}
          </h2>
          {/* Hint text explaining how to fill the current tab */}
          <p>
            {activeList === "visited"
              ? "Mark a place as visited from its detail page."
              : activeCollection
                ? "Add a saved place to this list from its detail page."
                : "Explore the map and save viewpoints you want to come back to."}
          </p>
          {/* Link to the map when there is nothing to show yet */}
          <Link className="favorite-button" href="/">
            Explore the map
          </Link>
        </div>
      // Block: grid of place cards; each links to the place and has a remove button
      ) : (
        // Grid container for the place cards
        <div className="saved-grid">
          {/* One card per place in the active tab, keyed by viewpoint id */}
          {places.map((viewpoint) => (
            <article className="saved-card" key={viewpoint.id}>
              {/* Whole card links to the place detail page; the id is URL encoded for safety */}
              <Link
                className="saved-card-link"
                href={`/viewpoints/${encodeURIComponent(viewpoint.id)}`}
              >
                {/* Place thumbnail; unoptimized skips Next.js resizing for these image URLs */}
                <Image
                  src={viewpoint.image}
                  // Empty alt text, since the place name below already labels the link
                  alt=""
                  width={480}
                  height={360}
                  unoptimized
                />
                {/* Name and area text shown on the card */}
                <span className="saved-card-copy">
                  <strong>{viewpoint.name}</strong>
                  <span>{viewpoint.area}</span>
                </span>
              </Link>
              {/* Remove button takes this place out of the active tab only */}
              <button
                className="saved-remove-button"
                type="button"
                // Remove the place from the active tab
                onClick={() => void removePlace(viewpoint.id)}
                // Disable every remove button while one removal is in progress
                disabled={Boolean(pendingPlaceId)}
              >
                {/* Button reads Removing while this card is the one being removed */}
                {pendingPlaceId === viewpoint.id ? "Removing…" : "Remove"}
              </button>
            {/* End of one place card */}
            </article>
          ))}
        </div>
      )}
    </main>
  // Returns the whole saved views page: header, list manager, heading, and the place grid or empty state
  );
}
