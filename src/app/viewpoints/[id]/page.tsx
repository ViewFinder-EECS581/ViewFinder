import type { Metadata } from "next";
import { ViewpointDetail } from "@/features/viewpoints/viewpoint-detail";

type ViewpointPageProps = {
  params: Promise<{ id: string }>;
};

export const metadata: Metadata = {
  title: "Viewpoint — ViewFinder",
  description: "A viewpoint shared on ViewFinder.",
};

export default async function ViewpointPage({ params }: ViewpointPageProps) {
  const { id } = await params;
  return <ViewpointDetail id={id} />;
}