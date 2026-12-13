import type { Metadata } from "next";
import { PublicProfile } from "@/features/profile/public-profile";

export const metadata: Metadata = {
  title: "Creator — ViewFinder",
  description: "A creator profile on ViewFinder.",
};

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicProfile slug={slug} />;
}
