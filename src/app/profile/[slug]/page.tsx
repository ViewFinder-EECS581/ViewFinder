import type { Metadata } from "next";
import { PublicProfile } from "@/features/profile/public-profile";
import { normalizeProfileSlug } from "@/features/profile/profile-model";

type ProfilePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  const name = normalizeProfileSlug(slug).replace(/-/g, " ");
  return {
    title: name ? `${name} — ViewFinder` : "Creator — ViewFinder",
    description: "A creator profile on ViewFinder.",
  };
}

export default async function SingleProfilePage({ params }: ProfilePageProps) {
  const { slug } = await params;
  return <PublicProfile slug={slug} />;
}
