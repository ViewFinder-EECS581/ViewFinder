/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/profile/page.tsx
 * Description: Profile route that renders the profile editor for the signed-in user.
 * Inputs: None (access is gated by proxy.ts).
 * Outputs: Renders the ProfileEditor feature.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-13
 */

import { ProfileEditor } from "@/features/profile/profile-editor";

// Block: Profile route; the page itself is only the ProfileEditor feature.
export default function ProfilePage() {
  // Renders the editor where the user changes their own profile.
  return <ProfileEditor />;
}
