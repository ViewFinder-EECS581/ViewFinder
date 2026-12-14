/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/saved/page.tsx
 * Description: Saved page that renders the SavedViews feature for the user's saved viewpoints.
 * Inputs: None (access is gated by proxy.ts).
 * Outputs: Renders the SavedViews feature.
 * Author: Lily Tran
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-12
 */

import { SavedViews } from "@/features/viewpoints/saved-views";

// Block: Saved views page; all of its content comes from the SavedViews feature.
export default function SavedPage() {
  // Renders the SavedViews feature, which lists the viewpoints the user saved.
  return <SavedViews />;
}
