/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/upload/page.tsx
 * Description: Upload route that renders the UploadForm feature, where users add a new viewpoint with photos.
 * Inputs: None (access is gated by proxy.ts).
 * Outputs: Renders the UploadForm feature.
 * Author: Ibaad Khatib
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-19
 */

import { UploadForm } from "@/features/upload/upload-form";

// Block: Upload route; the page is only the UploadForm feature.
export default function UploadPage() {
  // Renders the form where users add a new viewpoint with photos.
  return <UploadForm />;
}
