/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/add-photos-form.tsx
 * Description: Page form that adds photos to an existing viewpoint, uploading each file, saving the list, and cleaning up uploads if saving never starts.
 * Inputs: The viewpoint id from the route, the session state, the chosen files, and the stored viewpoint record.
 * Outputs: Uploads photos through the API, posts the photo list, redirects to the viewpoint on success, or shows an error.
 * Author: Heidi Schieb
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchSubmittedViewpoint, type SubmittedViewpoint } from "@/lib/viewpoint-store";
import {
  MAX_PHOTOS_PER_VIEWPOINT,
  MAX_PHOTO_BYTES,
  PHOTO_ACCEPT,
  getFriendlyUploadError,
} from "@/features/upload/upload-service";

// Block: uploads one photo to the upload route and returns its storage path with the original name.
async function uploadPhoto(file: File) {
  // Builds a multipart form so the file goes up as binary data.
  const data = new FormData();
  // Adds the file under the field name the upload route reads.
  data.append("media", file);
  // Posts the photo to the upload API route, which validates and stores it.
  const response = await fetch("/api/upload", { method: "POST", body: data });
  // Reads the JSON reply, which holds either a storage path or an error message.
  const uploaded = (await response.json()) as { path?: string; error?: string };
  // Treats a bad status or a missing path as a failure.
  if (!response.ok || !uploaded.path) {
    // Throws the server's error text when there is one, otherwise a generic message.
    throw new Error(uploaded.error ?? "The photo upload failed.");
  }
  // Returns the stored path and original file name, both needed to save the photo row.
  return { mediaPath: uploaded.path, photoName: file.name };
}

// Block: page form for adding photos to a viewpoint, with a sign-in gate and a limit on photo count.
export function AddPhotosForm({ id }: { id: string }) {
  // Next router, used for redirects after signing in and after saving.
  const router = useRouter();
  // Current sign-in state, used to redirect signed-out visitors to login.
  const auth = useAuthSession();
  // Loaded viewpoint: undefined while loading, null if not found, otherwise the record.
  const [viewpoint, setViewpoint] = useState<SubmittedViewpoint | null>();
  // Photos chosen in the file input.
  const [files, setFiles] = useState<File[]>([]);
  // Message shown to the user when validation or an upload fails.
  const [error, setError] = useState("");
  // True while uploading, which disables the controls.
  const [submitting, setSubmitting] = useState(false);
  // Path of the viewpoint's detail page, used for the back link and the redirect after saving.
  const detailUrl = `/viewpoints/${encodeURIComponent(id)}`;

  // Block: sends signed-out visitors to login and returns them here afterwards.
  useEffect(() => {
    // Only acts once the session is known to be signed out, not while it is still loading.
    if (auth.status === "signed-out") {
      // Replaces the history entry so the back button does not return to this page.
      router.replace(`/login?next=${encodeURIComponent(`${detailUrl}/photos`)}`);
    }
  }, [auth.status, detailUrl, router]);

  // Block: loads the viewpoint again whenever the route id changes.
  useEffect(() => {
    // Reads the viewpoint record from the store.
    fetchSubmittedViewpoint(id)
      // Stores the result, using null when no viewpoint matched the id.
      .then((found) => setViewpoint(found ?? null))
      // Records a null viewpoint and a friendly error if the load fails.
      .catch((loadError: unknown) => {
        // Stops the loading state so the form shows the failure.
        setViewpoint(null);
        // Turns the load error into a message the user can read.
        setError(getFriendlyUploadError(loadError));
      });
  }, [id]);

  // Renders nothing while the session is loading or after redirecting, so the form does not flash.
  if (auth.status === "loading" || auth.status === "signed-out") return null;

  // Block: photo slots left on this viewpoint, worked out from its current image count.
  const room = viewpoint
    // Counts one existing photo when the image list is missing, which gives fewer slots, not more.
    ? Math.max(0, MAX_PHOTOS_PER_VIEWPOINT - (viewpoint.images?.length ?? 1))
    // With no viewpoint loaded there is no room, so the upload controls are not offered.
    : 0;

  // Block: checks the chosen files, uploads them one by one, then saves the list to the viewpoint.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Stops the native form post so this handler controls the submit.
    event.preventDefault();
    // Clears the previous error before trying again.
    setError("");
    // Requires at least one file before uploading anything.
    if (!files.length) return setError("Choose at least one photo.");
    // Blocks a selection bigger than the remaining room.
    if (files.length > room) return setError(`There is room for ${room} more photos.`);
    // Rejects any file over the size limit before any upload starts.
    if (files.some((file) => file.size > MAX_PHOTO_BYTES)) {
      return setError("Each photo must be 10 MB or smaller.");
    }

    // Shows the uploading state and disables the controls.
    setSubmitting(true);
    // Collects the uploaded paths so they can be saved or removed if something fails.
    const photos: { mediaPath: string; photoName: string }[] = [];
    // Tracks whether the save request has started, which decides who removes uploads after a failure.
    let sent = false;
    try {
      // Uploads each file in turn; any failure jumps to the catch block.
      for (const file of files) photos.push(await uploadPhoto(file));
      // From here the server removes the files if it can't add them.
      // From this point the server removes the files itself if it cannot add them.
      sent = true;
      // Sends the photo list to the server, which adds the rows for this viewpoint.
      const response = await fetch(`/api/viewpoints/${encodeURIComponent(id)}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      // Reads the server reply, which may carry an error message.
      const result = (await response.json()) as { error?: string };
      // Throws the server error so the catch block can show it.
      if (!response.ok) throw new Error(result.error ?? "The photos could not be added.");
      // Goes back to the viewpoint once the photos are saved.
      router.push(detailUrl);
    // Block: failure path; removes uploaded files only if the server never took over the save.
    } catch (submitError) {
      // Only cleans up when the save never started, since the server cleans up after that point.
      if (!sent && photos.length) {
        // Gets a browser storage client to delete the orphaned uploads.
        await createSupabaseBrowserClient()
          // Uses the configured bucket name, falling back to the default viewpoints bucket.
          .storage.from(process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "viewpoints")
          // Deletes all the uploaded paths from storage in one call.
          .remove(photos.map(({ mediaPath }) => mediaPath))
          // Cleanup errors are ignored so they do not hide the original upload error.
          .catch(() => undefined);
      }
      // Shows the friendly message for the original failure.
      setError(getFriendlyUploadError(submitError));
      // Re-enables the form so the user can try again.
      setSubmitting(false);
    }
  }

  // Block: page markup with the header, heading and upload form.
  return (
    <main className="upload-shell">
      {/* Top bar with the logo link and a back link to the viewpoint. */}
      <header className="upload-header">
        <Link className="wordmark" href="/" aria-label="ViewFinder map">
          <span>viewfinder</span>
        </Link>
        <Link className="upload-back" href={detailUrl}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to viewpoint
        </Link>
      </header>

      {/* Block: main upload area with the page heading and the form. */}
      <div className="upload-layout">
        <div className="upload-heading">
          <p className="eyebrow">Add to a good find</p>
          <h1>Upload more photos</h1>
          {viewpoint && <p>{viewpoint.name}</p>}
        </div>

        {/* Block: the form; each state (loading, not found, full, ready) shows its own message. */}
        <form className="upload-form" onSubmit={handleSubmit}>
          {/* Shows a loading note while the viewpoint is being fetched. */}
          {viewpoint === undefined && <p role="status">Loading viewpoint…</p>}
          {/* Shows a not-found alert when the viewpoint does not exist and no other error is shown. */}
          {viewpoint === null && !error && <p role="alert">We couldn&apos;t find that viewpoint.</p>}
          {/* Shows a full message when no photo slots are left. */}
          {viewpoint && room === 0 && (
            <p role="status">This viewpoint already has {MAX_PHOTOS_PER_VIEWPOINT} photos.</p>
          )}
          {/* Block: file picker and submit button, only offered when there is room for more photos. */}
          {viewpoint && room > 0 && (
            <>
              {/* Wrapper for the file input and its visible label. */}
              <div className="photo-field">
                <span>Photos</span>
                {/* Native file input with an aria-label; the label below is the visible click target. */}
                <input
                  accept={PHOTO_ACCEPT}
                  aria-label="Choose photos"
                  className="photo-input"
                  disabled={submitting}
                  id="more-photos"
                  multiple
                  // Clears any old error and stores the newly chosen files.
                  onChange={(event) => {
                    setError("");
                    // Turns the FileList into an array so the files can be counted and mapped.
                    setFiles(Array.from(event.target.files ?? []));
                  }}
                  type="file"
                />
                {/* Visible drop area tied to the input by id, so clicking it opens the file picker. */}
                <label className="photo-drop" htmlFor="more-photos">
                  <ImagePlus size={26} aria-hidden="true" />
                  {/* Shows how many files are selected. */}
                  <strong>{files.length ? `${files.length} selected` : "Choose photos"}</strong>
                  <span>
                    Room for {room} more (PNG, JPG, WEBP, 10 MB each)
                  {/* Tells the user the remaining room and the size limits. */}
                  </span>
                </label>
                {/* Lists the chosen file names so the user can check them before uploading. */}
                {files.length > 0 && (
                  <ul className="upload-hint">
                    {/* Uses the index as key because the same file name can appear twice in one selection. */}
                    {files.map((file, index) => <li key={index}>{file.name}</li>)}
                  </ul>
                )}
              </div>
              {/* Disabled while uploading; the label switches to the uploading text. */}
              <Button className="upload-submit" disabled={submitting} type="submit">
                {submitting ? "Uploading…" : "Add photos"}
              </Button>
            </>
          )}
          {/* Shows the error in an alert region so screen readers announce it. */}
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </div>
    </main>
  );
}