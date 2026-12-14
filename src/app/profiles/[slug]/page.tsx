/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/profiles/[slug]/page.tsx
 * Description: Public creator profile page for the slug in the URL. It sets the tab title and description, then renders the PublicProfile feature.
 * Inputs: Route param slug (a promise of { slug }).
 * Outputs: Renders PublicProfile for that slug and sets static metadata.
 * Author: Zain Cheema
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation
 * Creation date: 2026-12-08
 */

import type { Metadata } from "next";
import { PublicProfile } from "@/features/profile/public-profile";

// Block: Static metadata that sets the tab title and description for public creator profiles.
export const metadata: Metadata = {
  title: "Creator — ViewFinder",
  description: "A creator profile on ViewFinder.",
};

// Block: Async page for a creator's public profile, identified by the slug in the URL.
export default async function ProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  // Awaits the params promise to read the slug from the URL.
  const { slug } = await params;
  // Renders PublicProfile for that slug; the feature loads the profile data itself.
  return <PublicProfile slug={slug} />;
}
