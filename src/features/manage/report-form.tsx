"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function ReportForm({ viewpointId }: { viewpointId: string }) {
  const auth = useAuthSession();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  if (auth.status === "signed-out") {
    return (
      <p className="review-sign-in">
        <Link href={`/login?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}>Sign in</Link> to report a
        problem.
      </p>
    );
  }
  if (auth.status !== "signed-in") return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    const { error } = await createSupabaseBrowserClient()
      .from("viewpoint_reports")
      .insert({ viewpoint_id: viewpointId, reason: reason.trim() });
    setSending(false);
    setMessage(
      !error
        ? "Thanks, we'll take a look."
        : error.code === "23505"
          ? "You've already reported this viewpoint. Thanks for letting us know."
          : "The report could not be sent. Try again.",
    );
  }

  return (
    <details className="manage-panel">
      <summary>Report a problem</summary>
      {message ? (
        <p className="review-notice" role="status">{message}</p>
      ) : (
        <form className="review-form" onSubmit={submit}>
          <label className="review-comment-label" htmlFor="report-reason">What&apos;s wrong?</label>
          <textarea
            id="report-reason"
            className="review-comment"
            maxLength={500}
            required
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <button className="review-submit" disabled={sending || !reason.trim()} type="submit">
            {sending ? "Sending…" : "Send report"}
          </button>
        </form>
      )}
    </details>
  );
}
