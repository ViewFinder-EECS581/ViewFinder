/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/viewpoints/[id]/photos/page.tsx
 * Description: Page for adding more photos to an existing viewpoint. It reads the id from the URL and passes it to the AddPhotosForm feature.
 * Inputs: Route param id (a promise of { id }).
 * Outputs: Renders AddPhotosForm with the decoded id.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-12-12
 */

import type { Metadata } from "next";
import { AddPhotosForm } from "@/features/upload/add-photos-form";

// Block: Static metadata that sets the tab title for the add-photos page.
export const metadata: Metadata = { title: "Upload more photos — ViewFinder" };

// Block: Async page for adding photos to a viewpoint, with the id taken from the URL.
export default async function AddPhotosPage({ params }: { params: Promise<{ id: string }> }) {
  // Awaits params to read the id.
  const { id } = await params;
  // Decodes the id, which may be percent-encoded in the URL, before passing it to the form.
  return <AddPhotosForm id={decodeURIComponent(id)} />;
}