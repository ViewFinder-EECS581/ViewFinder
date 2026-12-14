/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/manage/admin-panel.tsx
 * Description: Admin only moderation list of reported or hidden viewpoints, with restore and remove actions.
 * Inputs: Auth session state; Supabase tables viewpoint_reports and viewpoints; admin clicks on Restore or Remove.
 * Outputs: Renders the flagged list; restore writes to Supabase, remove calls the DELETE API route.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation
 * Creation date: 2026-12-13
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

// Block: shape of a flagged viewpoint: its id, title, hidden flag and the report reasons
type Flagged = { id: string; title: string; hidden: boolean; reasons: string[] };

// Block: loads reports, then fetches the matching viewpoints plus any hidden ones
async function loadFlagged(): Promise<Flagged[]> {
  // Create the browser Supabase client for both queries
  const supabase = createSupabaseBrowserClient();
  // Load every report row, keeping only the viewpoint id and the reason text
  const { data: reports, error } = await supabase.from("viewpoint_reports").select("viewpoint_id,reason");
  // Surface report query errors so the caller can show a message
  if (error) throw error;
  // Collect unique viewpoint ids so each reported viewpoint is only listed once
  const ids = [...new Set(reports.map(({ viewpoint_id }) => viewpoint_id))];
  // Fetch viewpoints that are hidden or have at least one report
  const { data: viewpoints, error: viewpointError } = await supabase
    .from("viewpoints")
    .select("id,title,hidden")
    // Combine the hidden flag and the reported ids into one filter string
    .or(ids.length ? `hidden.eq.true,id.in.(${ids.join(",")})` : "hidden.eq.true");
  // Surface viewpoint query errors to the caller
  if (viewpointError) throw viewpointError;
  // Attach each viewpoint's reasons by matching its id against the report rows
  return viewpoints.map((viewpoint) => ({
    ...viewpoint,
    // Collects the reason strings for this viewpoint from the report rows
    reasons: reports.filter(({ viewpoint_id }) => viewpoint_id === viewpoint.id).map(({ reason }) => reason),
  }));
}

// Block: admin only moderation list with restore and remove actions
export function AdminPanel() {
  // Read the shared auth session state
  const auth = useAuthSession();
  // Admin check reads the role from app metadata, which users cannot change themselves
  const isAdmin = auth.user?.app_metadata?.role === "admin";
  // Null means not loaded yet; an array holds the flagged list once fetched
  const [items, setItems] = useState<Flagged[] | null>(null);
  // Holds a message shown when loading or a moderation action fails
  const [error, setError] = useState("");

  // Block: reloads the flagged list and records a load failure in the error state
  const refresh = useCallback(() => {
    // Load the list, storing the result or setting the error message
    loadFlagged().then(setItems, () => setError("Could not load reported viewpoints."));
  }, []);

  // Block: loads the list once the user is confirmed to be an admin
  useEffect(() => {
    // Only admins trigger the load, so non admins never hit the moderation queries
    if (isAdmin) refresh();
  }, [isAdmin, refresh]);

  // Block: restore deletes the viewpoint's reports and un hides the viewpoint
  async function restore(id: string) {
    // Create the browser client for both writes
    const supabase = createSupabaseBrowserClient();
    // Run the two writes in order and keep the first error that happens
    const failed =
      // Clear the reports so the viewpoint no longer shows as flagged
      (await supabase.from("viewpoint_reports").delete().eq("viewpoint_id", id)).error ||
      // Un-hide the viewpoint; it only runs when the report delete succeeded
      (await supabase.from("viewpoints").update({ hidden: false }).eq("id", id)).error;
    // Show a restore error when either write failed
    if (failed) setError("Could not restore that viewpoint.");
    // Reload the list so the change shows right away
    refresh();
  }

  // Block: confirms with the user, then deletes the viewpoint through its API route
  async function remove(item: Flagged) {
    // Ask first, since removing a viewpoint and its photos cannot be undone
    if (!window.confirm(`Remove "${item.title}" and all of its photos? This can't be undone.`)) return;
    // Call the API route, which removes the viewpoint and its media on the server
    const response = await fetch(`/api/viewpoints/${encodeURIComponent(item.id)}`, { method: "DELETE" }).catch(
      // Turn a network failure into null so it is handled like a failed response
      () => null,
    );
    // Show an error when the request failed or returned a non ok status
    if (!response?.ok) setError("Could not remove that viewpoint.");
    // Reload either way so the list matches what the server now has
    refresh();
  }

  // Show a loading note until the auth session has resolved
  if (auth.status === "loading") return <p className="review-muted">Loading…</p>;
  // Ask signed out visitors to sign in, with a return path to the admin page
  if (auth.status !== "signed-in") {
    return (
      <p className="review-sign-in">
        <Link href="/login?next=%2Fadmin">Sign in</Link> to moderate viewpoints.
      </p>
    );
  }
  // Signed in users without the admin role see a not authorized message
  if (!isAdmin) return <p className="review-error" role="alert">Not authorized.</p>;

  // Block: the list of flagged viewpoints with counts, reasons and action buttons
  return (
    <>
      {/* Shows the latest action error above the list */}
      {error && <p className="review-error" role="alert">{error}</p>}
      {/* Shows a loading note until the first fetch finishes */}
      {!items ? (
        <p className="review-muted">Loading reported viewpoints…</p>
      // Friendly empty message when nothing is flagged
      ) : items.length === 0 ? (
        <p className="review-muted">Nothing to review.</p>
      ) : (
        // One card per flagged viewpoint
        <ul className="review-list">
          {/* Iterate the flagged items, keyed by id so rows update correctly */}
          {items.map((item) => (
            <li className="review-card" key={item.id}>
              <h2>
                {/* Title links to the public viewpoint page so the admin can open it */}
                <Link href={`/viewpoints/${encodeURIComponent(item.id)}`}>{item.title}</Link>
              </h2>
              <p className="review-muted">
                {/* Shows hidden or visible state and the report count */}
                {item.hidden ? "Hidden" : "Visible"} · {item.reasons.length} report
                {/* Adds an s to the count when there is not exactly one report */}
                {item.reasons.length === 1 ? "" : "s"}
              </p>
              {/* Lists each report reason as its own item */}
              <ul>
                {/* Keyed by index because the same reason text can appear more than once */}
                {item.reasons.map((reason, index) => (
                  <li key={index}>{reason}</li>
                ))}
              </ul>
              {/* Restore and Remove buttons for this item */}
              <div className="manage-actions">
                {/* Restore is fired from the click; any failure is captured inside the handler */}
                <button className="review-submit" onClick={() => void restore(item.id)} type="button">
                  Restore
                </button>
                {/* Remove uses the danger style to signal it is destructive */}
                <button className="manage-danger" onClick={() => void remove(item)} type="button">
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
