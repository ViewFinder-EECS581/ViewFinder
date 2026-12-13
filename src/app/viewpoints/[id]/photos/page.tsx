import type { Metadata } from "next";
import { AddPhotosForm } from "@/features/upload/add-photos-form";

export const metadata: Metadata = { title: "Upload more photos — ViewFinder" };

export default async function AddPhotosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AddPhotosForm id={decodeURIComponent(id)} />;
}