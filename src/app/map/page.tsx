/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/map/page.tsx
 * Description: Legacy map route that now only redirects to the home page, where the map lives. Old links keep working.
 * Inputs: None.
 * Outputs: Performs a redirect to "/". Renders nothing.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-11-05
 */

import { redirect } from "next/navigation";

// Block: Legacy map route that now only redirects to the home page.
export default function MapPage() {
  // Redirects to the home route, which hosts the map, so old links keep working.
  redirect("/");
}
