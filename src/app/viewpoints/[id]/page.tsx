/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/viewpoints/[id]/page.tsx
 * Description: Detail page for one viewpoint. It sets the tab title and description, then renders the ViewpointDetail feature for the id in the URL.
 * Inputs: Route param id (a promise of { id }).
 * Outputs: Renders ViewpointDetail for that id and sets static metadata.
 * Author: Ibaad Khatib
 * Collaborators: Aiman Boullaouz, Heidi Schieb
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-11-19
 */

import type { Metadata } from "next";
import { ViewpointDetail } from "@/features/viewpoints/viewpoint-detail";

// Block: Props type for this route; params is a promise in this Next.js version.
type ViewpointPageProps = {
  params: Promise<{ id: string }>;
};

// Block: Static metadata that sets the tab title and description for the viewpoint detail page.
export const metadata: Metadata = {
  title: "Viewpoint — ViewFinder",
  description: "A viewpoint shared on ViewFinder.",
};

// Block: Async page for one viewpoint, identified by the dynamic id segment in the URL.
export default async function ViewpointPage({ params }: ViewpointPageProps) {
  // Awaits params to read the id from the URL.
  const { id } = await params;
  // Renders ViewpointDetail for that id; the feature loads the viewpoint data itself.
  return <ViewpointDetail id={id} />;
}