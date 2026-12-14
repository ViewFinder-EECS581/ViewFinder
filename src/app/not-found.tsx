/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/not-found.tsx
 * Description: Custom 404 page shown when no route matches. It shows a status label, an empty state with a map pin icon, and a link back to the map.
 * Inputs: None.
 * Outputs: Renders the not-found markup with a link to "/".
 * Author: Zain Cheema
 * Collaborators: Alice Mungamuri, Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, Lucide icons documentation
 * Creation date: 2026-11-19
 */

import { MapPinOff } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";

// Block: Custom 404 page shown when no route matches the requested URL.
export default function NotFound() {
  // Block: Layout with the status label, empty state and a link back to the map.
  return (
    // Main route-state wrapper, styled like the loading and error screens.
    <main className="route-state">
      {/* Eyebrow label that marks the status as 404 so it is easy to scan. */}
      <p className="eyebrow">404 · Not found</p>
      {/* Block: Empty state with a map pin icon. Its title is rendered as the page h1. */}
      <EmptyState
        titleAs="h1"
        icon={MapPinOff}
        title="We couldn't find that page."
        description="The place or address may have changed."
        // Action slot holding the link back to the map.
        action={
          <Link className="route-state-action" href="/">
            Back to the map
          </Link>
        }
      />
    </main>
  );
}
