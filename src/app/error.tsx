/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/error.tsx
 * Description: Client error boundary for route segments. When a page throws, it logs the error and shows a message with retry and a link back to the map.
 * Inputs: Props error (the thrown Error with optional digest) and reset (a function that retries the segment), supplied by Next.js.
 * Outputs: Renders the error screen. Calls console.error once per error object. Calling reset re-renders the segment.
 * Author: Zain Cheema
 * Collaborators: Heidi Schieb, Alice Mungamuri, Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation
 * Creation date: 2026-11-19
 */

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { InlineError } from "@/components/ui/inline-error";

// Block: Client error boundary that Next.js renders when a route segment throws.
export default function ViewpointError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Block: Logs the caught error to the console so developers can see the stack trace.
  useEffect(() => {
    // Writes the error to the console so the stack trace is visible while debugging.
    console.error(error);
  }, [error]);

  // Block: Renders the failure message, a retry control and a link back to the map.
  return (
    <main className="route-state">
      <p className="eyebrow">Something went wrong</p>
      <h1>We couldn&apos;t load this viewpoint.</h1>
      {/* Shows an inline error with the reset handler, so the user can retry the failed route. */}
      <InlineError
        message="Check your connection, then try again."
        onRetry={reset}
      />
      <div className="route-state-actions">
        {/* Gives a safe fallback link back to the map when retrying is not enough. */}
        <Link className="route-state-action" href="/">
          Back to the map
        </Link>
      </div>
    </main>
  );
}