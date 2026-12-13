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

async function uploadPhoto(file: File) {
  const data = new FormData();
  data.append("media", file);
  const response = await fetch("/api/upload", { method: "POST", body: data });
  const uploaded = (await response.json()) as { path?: string; error?: string };
  if (!response.ok || !uploaded.path) {
    throw new Error(uploaded.error ?? "The photo upload failed.");
  }
  return { mediaPath: uploaded.path, photoName: file.name };
}

export function AddPhotosForm({ id }: { id: string }) {
  const router = useRouter();
  const auth = useAuthSession();
  const [viewpoint, setViewpoint] = useState<SubmittedViewpoint | null>();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const detailUrl = `/viewpoints/${encodeURIComponent(id)}`;

  useEffect(() => {
    if (auth.status === "signed-out") {
      router.replace(`/login?next=${encodeURIComponent(`${detailUrl}/photos`)}`);
    }
  }, [auth.status, detailUrl, router]);

  useEffect(() => {
    fetchSubmittedViewpoint(id)
      .then((found) => setViewpoint(found ?? null))
      .catch((loadError: unknown) => {
        setViewpoint(null);
        setError(getFriendlyUploadError(loadError));
      });
  }, [id]);

  if (auth.status === "loading" || auth.status === "signed-out") return null;

  const room = viewpoint
    ? Math.max(0, MAX_PHOTOS_PER_VIEWPOINT - (viewpoint.images?.length ?? 1))
    : 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!files.length) return setError("Choose at least one photo.");
    if (files.length > room) return setError(`There is room for ${room} more photos.`);
    if (files.some((file) => file.size > MAX_PHOTO_BYTES)) {
      return setError("Each photo must be 10 MB or smaller.");
    }

    setSubmitting(true);
    const photos: { mediaPath: string; photoName: string }[] = [];
    let sent = false;
    try {
      for (const file of files) photos.push(await uploadPhoto(file));
      // From here the server removes the files if it can't add them.
      sent = true;
      const response = await fetch(`/api/viewpoints/${encodeURIComponent(id)}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The photos could not be added.");
      router.push(detailUrl);
    } catch (submitError) {
      if (!sent && photos.length) {
        await createSupabaseBrowserClient()
          .storage.from(process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "viewpoints")
          .remove(photos.map(({ mediaPath }) => mediaPath))
          .catch(() => undefined);
      }
      setError(getFriendlyUploadError(submitError));
      setSubmitting(false);
    }
  }

  return (
    <main className="upload-shell">
      <header className="upload-header">
        <Link className="wordmark" href="/map" aria-label="ViewFinder map">
          <span>viewfinder</span>
        </Link>
        <Link className="upload-back" href={detailUrl}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to viewpoint
        </Link>
      </header>

      <div className="upload-layout">
        <div className="upload-heading">
          <p className="eyebrow">Add to a good find</p>
          <h1>Upload more photos</h1>
          {viewpoint && <p>{viewpoint.name}</p>}
        </div>

        <form className="upload-form" onSubmit={handleSubmit}>
          {viewpoint === undefined && <p role="status">Loading viewpoint…</p>}
          {viewpoint === null && !error && <p role="alert">We couldn&apos;t find that viewpoint.</p>}
          {viewpoint && room === 0 && (
            <p role="status">This viewpoint already has {MAX_PHOTOS_PER_VIEWPOINT} photos.</p>
          )}
          {viewpoint && room > 0 && (
            <>
              <div className="photo-field">
                <span>Photos</span>
                <input
                  accept={PHOTO_ACCEPT}
                  aria-label="Choose photos"
                  className="photo-input"
                  disabled={submitting}
                  id="more-photos"
                  multiple
                  onChange={(event) => {
                    setError("");
                    setFiles(Array.from(event.target.files ?? []));
                  }}
                  type="file"
                />
                <label className="photo-drop" htmlFor="more-photos">
                  <ImagePlus size={26} aria-hidden="true" />
                  <strong>{files.length ? `${files.length} selected` : "Choose photos"}</strong>
                  <span>
                    Room for {room} more (PNG, JPG, WEBP, 10 MB each)
                  </span>
                </label>
                {files.length > 0 && (
                  <ul className="upload-hint">
                    {files.map((file, index) => <li key={index}>{file.name}</li>)}
                  </ul>
                )}
              </div>
              <Button className="upload-submit" disabled={submitting} type="submit">
                {submitting ? "Uploading…" : "Add photos"}
              </Button>
            </>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </div>
    </main>
  );
}