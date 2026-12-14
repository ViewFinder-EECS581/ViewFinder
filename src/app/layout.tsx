/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/layout.tsx
 * Description: Root layout for the app. It sets the document language, the default metadata and the global stylesheets, and wraps every page.
 * Inputs: children (the routed page content) from Next.js.
 * Outputs: Renders the html and body elements around the page content.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, MapLibre GL JS and react-map-gl documentation
 * Creation date: 2026-11-05
 */

import type { Metadata } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

// Block: Site-wide metadata for the document title and description.
export const metadata: Metadata = {
  // Title used in the browser tab when a page does not set its own title.
  title: "ViewFinder — Find your outside",
  // Meta description used by search engines and link previews.
  description: "A thoughtful map for finding your next favorite view.",
};

// Block: Root layout that wraps every page; sets the document language and loads the global styles.
export default function RootLayout({
  children,
}: Readonly<{
  // Typed children prop: whatever page content the router renders inside this layout.
  children: React.ReactNode;
}>) {
  // Block: Renders the html and body elements; the children are the page content.
  return (
    // Sets the document language to English for screen readers and browser translation.
    <html lang="en">
      {/* Renders the routed page content directly inside the body. */}
      <body>{children}</body>
    </html>
  );
}
