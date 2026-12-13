"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Flagged = { id: string; title: string; hidden: boolean; reasons: string[] };

async function loadFlagged(): Promise<Flagged[]> {
  const supabase = createSupabaseBrowserClient();
  const { data: reports, error } = await supabase.from("viewpoint_reports").select("viewpoint_id,reason");
  if (error) throw error;
  const ids = [...new Set(reports.map(({ viewpoint_id }) => viewpoint_id))];
  const { data: viewpoints, error: viewpointError } = await supabase
    .from("viewpoints")
    .select("id,title,hidden")
    .or(ids.length ? `hidden.eq.true,id.in.(${ids.join(",")})` : "hidden.eq.true");
  if (viewpointError) throw viewpointError;
  return viewpoints.map((viewpoint) => ({
    ...viewpoint,
    reasons: reports.filter(({ viewpoint_id }) => viewpoint_id === viewpoint.id).map(({ reason }) => reason),
  }));
}

export function AdminPanel() {
  const auth = useAuthSession();
  const isAdmin = auth.user?.app_metadata?.role === "admin";
  const [items, setItems] = useState<Flagged[] | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(() => {
    loadFlagged().then(setItems, () => setError("Could not load reported viewpoints."));
  }, []);

  useEffect(() => {
    if (isAdmin) refresh();
  }, [isAdmin, refresh]);

  async function restore(id: string) {
    const supabase = createSupabaseBrowserClient();
    const failed =
      (await supabase.from("viewpoint_reports").delete().eq("viewpoint_id", id)).error ||
      (await supabase.from("viewpoints").update({ hidden: false }).eq("id", id)).error;
    if (failed) setError("Could not restore that viewpoint.");
    refresh();
  }

  async function remove(item: Flagged) {
    if (!window.confirm(`Remove "${item.title}" and all of its photos? This can't be undone.`)) return;
    const response = await fetch(`/api/viewpoints/${encodeURIComponent(item.id)}`, { method: "DELETE" }).catch(
      () => null,
    );
    if (!response?.ok) setError("Could not remove that viewpoint.");
    refresh();
  }

  if (auth.status === "loading") return <p className="review-muted">Loading…</p>;
  if (auth.status !== "signed-in") {
    return (
      <p className="review-sign-in">
        <Link href="/login?next=%2Fadmin">Sign in</Link> to moderate viewpoints.
      </p>
    );
  }
  if (!isAdmin) return <p className="review-error" role="alert">Not authorized.</p>;

  return (
    <>
      {error && <p className="review-error" role="alert">{error}</p>}
      {!items ? (
        <p className="review-muted">Loading reported viewpoints…</p>
      ) : items.length === 0 ? (
        <p className="review-muted">Nothing to review.</p>
      ) : (
        <ul className="review-list">
          {items.map((item) => (
            <li className="review-card" key={item.id}>
              <h2>
                <Link href={`/viewpoints/${encodeURIComponent(item.id)}`}>{item.title}</Link>
              </h2>
              <p className="review-muted">
                {item.hidden ? "Hidden" : "Visible"} · {item.reasons.length} report
                {item.reasons.length === 1 ? "" : "s"}
              </p>
              <ul>
                {item.reasons.map((reason, index) => (
                  <li key={index}>{reason}</li>
                ))}
              </ul>
              <div className="manage-actions">
                <button className="review-submit" onClick={() => void restore(item.id)} type="button">
                  Restore
                </button>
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
