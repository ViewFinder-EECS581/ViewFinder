/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/manage/report-form.tsx
 * Description: Report form for signed in users to flag a problem with a viewpoint, with a sign in prompt for guests.
 * Inputs: viewpointId prop; auth session status; reason text typed into the textarea.
 * Outputs: Inserts a row into viewpoint_reports and shows a result message; renders nothing while the session loads.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation
 * Creation date: 2026-12-13
 */

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

// Block: report form for signed in users; guests see a sign in prompt instead
export function ReportForm({ viewpointId }: { viewpointId: string }) {
  // Read the auth session status to choose between the prompt, the form or nothing
  const auth = useAuthSession();
  // Text typed into the report box
  const [reason, setReason] = useState("");
  // True while the insert request is in flight
  const [sending, setSending] = useState(false);
  // Result message shown after the report is sent or fails
  const [message, setMessage] = useState("");

  // Block: guests get a sign in link that returns them to this viewpoint afterwards
  if (auth.status === "signed-out") {
    return (
      <p className="review-sign-in">
        {/* Sign in link carries this viewpoint as the next path so the user comes back after login */}
        <Link href={`/login?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}>Sign in</Link> to report a
        problem.
      </p>
    );
  }
  // While the session loads, render nothing so the form does not flash
  if (auth.status !== "signed-in") return null;

  // Block: inserts the report and sets a message from the result
  async function submit(event: FormEvent) {
    // Stop the native form submit so the page does not reload
    event.preventDefault();
    // Show the sending state while the insert runs
    setSending(true);
    // Start the insert with the browser client; the reason is trimmed before saving
    const { error } = await createSupabaseBrowserClient()
      // Target the viewpoint_reports table
      .from("viewpoint_reports")
      // Row holds the viewpoint id and trimmed reason; the database rejects duplicates
      .insert({ viewpoint_id: viewpointId, reason: reason.trim() });
    // Clear the sending state once the insert returns
    setSending(false);
    // Pick the result message from the outcome of the insert
    setMessage(
      // Clean insert shows the thanks message
      !error
        ? "Thanks, we'll take a look."
        // Postgres 23505 means a unique violation, so this user already reported the viewpoint
        : error.code === "23505"
          ? "You've already reported this viewpoint. Thanks for letting us know."
          // Any other failure shows a generic retry message
          : "The report could not be sent. Try again.",
    );
  }

  // Block: collapsible panel with the report textarea, or the result message after sending
  return (
    // Native details element keeps the form collapsed until the user opens it
    <details className="manage-panel">
      <summary>Report a problem</summary>
      {/* Once a message exists it replaces the form, so the report cannot be sent twice */}
      {message ? (
        <p className="review-notice" role="status">{message}</p>
      ) : (
        // Form submit runs the insert handler
        <form className="review-form" onSubmit={submit}>
          {/* Label tied to the textarea by id so screen readers read the question */}
          <label className="review-comment-label" htmlFor="report-reason">What&apos;s wrong?</label>
          {/* Free text reason, capped at 500 characters */}
          <textarea
            id="report-reason"
            className="review-comment"
            maxLength={500}
            // Browser requires a reason before the form can submit
            required
            rows={3}
            value={reason}
            // Keep the reason state in sync with what the user types
            onChange={(event) => setReason(event.target.value)}
          />
          {/* Button stays disabled until there is non blank text and no send is running */}
          <button className="review-submit" disabled={sending || !reason.trim()} type="submit">
            {sending ? "Sending…" : "Send report"}
          </button>
        </form>
      )}
    </details>
  );
}
