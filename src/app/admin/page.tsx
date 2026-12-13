import type { Metadata } from "next";
import { AdminPanel } from "@/features/manage/admin-panel";

export const metadata: Metadata = { title: "Moderation — ViewFinder" };

export default function AdminPage() {
  return (
    <main className="detail-shell review-section">
      <h1>Reported viewpoints</h1>
      <AdminPanel />
    </main>
  );
}
