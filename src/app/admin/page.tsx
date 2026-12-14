/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/admin/page.tsx
 * Description: Moderation page at the admin route. It renders a heading and the AdminPanel feature that lists reported viewpoints.
 * Inputs: None (no props or params; route is reached directly).
 * Outputs: Renders the reported-viewpoints page markup with the AdminPanel inside. Sets the page metadata title.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-12-13
 */

import type { Metadata } from "next";
import { AdminPanel } from "@/features/manage/admin-panel";

// Block: Static metadata that sets the browser tab title for the moderation page.
export const metadata: Metadata = { title: "Moderation — ViewFinder" };

// Block: Moderation page component. Only renders markup; the admin data lives in AdminPanel.
export default function AdminPage() {
  return (
    // Block: Main wrapper styled as a detail shell with the review-section class.
    <main className="detail-shell review-section">
      {/* Visible page heading that tells moderators what this list contains. */}
      <h1>Reported viewpoints</h1>
      {/* Renders AdminPanel; proxy.ts only checks sign-in, so role checks happen in the panel or its API. */}
      <AdminPanel />
    </main>
  );
}
