/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/duplicate-notice.tsx
 * Description: Alert shown when an upload matches an existing viewpoint, with a link to that viewpoint.
 * Inputs: A viewpoint object with its id and name.
 * Outputs: Renders the duplicate alert with a link to the viewpoint's detail page.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-12-12
 */

import Link from "next/link";

// Takes only the matched viewpoint's id and name, which is all the notice needs.
export function DuplicateNotice({ viewpoint }: { viewpoint: { id: string; name: string } }) {
  // Renders the notice as a form-error alert.
  return (
    // Announced to screen readers as soon as it appears.
    <p className="form-error" role="alert">
      {/* States the duplicate and points to the link placed right after it. */}
      This viewpoint already exists.{" "}
      {/* Block: link to the existing viewpoint's detail page; the id is encoded for the URL. */}
      <Link className="underline" href={`/viewpoints/${encodeURIComponent(viewpoint.id)}`}>
        {/* Shows the existing viewpoint's name as the link text. */}
        View {viewpoint.name}
      </Link>
    </p>
  );
}