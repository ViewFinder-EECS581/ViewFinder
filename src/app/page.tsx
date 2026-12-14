/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/page.tsx
 * Description: Home route. It renders the discovery map as the whole page content.
 * Inputs: None.
 * Outputs: Renders the DiscoveryMap feature.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-05
 */

import { DiscoveryMap } from "@/features/map/discovery-map";

// Block: Home route; the page is just the DiscoveryMap feature.
export default function Home() {
  // Renders the discovery map, which is the main view of the app.
  return <DiscoveryMap />;
}
