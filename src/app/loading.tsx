/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/loading.tsx
 * Description: Loading fallback that Next.js shows while a route segment is loading. It shows a spinner and a visible loading message.
 * Inputs: None.
 * Outputs: Renders a centered loading layout with a spinner and text.
 * Author: Zain Cheema
 * Collaborators: Alice Mungamuri
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-19
 */

import { Spinner } from "@/components/ui/spinner";

// Block: Loading fallback Next.js shows while a route segment is being fetched.
export default function Loading() {
  return (
    // Block: Centered route-state layout holding the spinner and the loading message.
    <main className="route-state">
      {/* Spinner with an accessible label, which is what screen readers announce. */}
      <Spinner label="Loading ViewFinder…" />
      {/* Visible copy only; Spinner's label is what screen readers announce. */}
      {/* Visible loading text, hidden from assistive tech because the spinner label already speaks it. */}
      <p aria-hidden="true">Loading ViewFinder…</p>
    </main>
  );
}
