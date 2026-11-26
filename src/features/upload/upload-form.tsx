"use client";

import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImagePlus, LoaderCircle, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isSignedIn, subscribeToAuthSession } from "@/lib/auth-session";
import {
  lightingAstronomyCategories,
  type LightingAstronomyCategory,
} from "@/lib/mock-viewpoints";
import { saveSubmittedViewpoint } from "@/lib/viewpoint-store";
import { suggestLightingAstronomyCategories } from "@/features/map/lighting-astronomy-filter";
import {
  getFriendlyUploadError,
  validatePhoto,
} from "@/features/upload/upload-service";
import { RichTextEditor, type JSONContent } from "@/features/upload/rich-text-editor";
import { richTextText, sanitizeRichTextJson } from "@/features/viewpoints/rich-text";

const subscribeToNothing = () => () => {};

export function UploadForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const signedIn = useSyncExternalStore(
    subscribeToAuthSession,
    isSignedIn,
    () => false,
  );
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [error, setError] = useState("");
  const [description, setDescription] = useState<JSONContent>({
    type: "doc",
    content: [{ type: "paragraph" }],
  });
  const descriptionText = useMemo(
    () => richTextText(description),
    [description],
  );
  const suggestedCategories = useMemo(
    () => suggestLightingAstronomyCategories(descriptionText),
    [descriptionText],
  );
  const [categoryOverrides, setCategoryOverrides] = useState<
    Partial<Record<LightingAstronomyCategory, boolean>>
  >({});
  const selectedCategories = useMemo(
    () =>
      lightingAstronomyCategories
        .filter(
          ({ value }) =>
            categoryOverrides[value] ?? suggestedCategories.includes(value),
        )
        .map(({ value }) => value),
    [categoryOverrides, suggestedCategories],
  );

  useEffect(() => {
    if (hydrated && !signedIn) {
      router.replace("/?next=/upload");
    }
  }, [hydrated, router, signedIn]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setError("");
    if (!file) {
      setPhoto(null);
      setPreview("");
      return;
    }
    setReadingPhoto(true);
    setPhoto(null);
    setPreview("");
    void file.arrayBuffer()
      .then((buffer) => {
        validatePhoto(new Uint8Array(buffer), file.type, file.size);
        setPhoto(file);
        setPreview(URL.createObjectURL(file));
      })
      .catch((validationError) => {
        setError(
          validationError instanceof Error
            ? validationError.message
            : "Choose a valid PNG, JPEG, or WEBP image.",
        );
        event.target.value = "";
      })
      .finally(() => setReadingPhoto(false));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!photo) {
      setError("Add a photo to continue.");
      fileInputRef.current?.focus();
      return;
    }

    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const descriptionJson = sanitizeRichTextJson(description);
    const submittedDescriptionText = richTextText(descriptionJson);
    const latitude = Number(data.get("latitude"));
    const longitude = Number(data.get("longitude"));
    if (!title || !submittedDescriptionText) {
      setError("Add a title and description.");
      return;
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      setError("Enter a valid latitude between -90 and 90.");
      return;
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError("Enter a valid longitude between -180 and 180.");
      return;
    }

    setSubmitting(true);
    try {
      const uploadData = new FormData();
      uploadData.append("photo", photo);
      const uploadResponse = await fetch("/api/upload", {
        method: "POST",
        body: uploadData,
      });
      const uploaded = await uploadResponse.json() as
        | { path: string; publicUrl: string }
        | { error: string };
      if (!uploadResponse.ok) {
        throw new Error(
          "error" in uploaded ? uploaded.error : "The photo upload failed.",
        );
      }
      if (!("publicUrl" in uploaded)) {
        throw new Error("The photo upload did not return a public URL.");
      }

      const id = `${title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"")}-${Date.now()}`;
      saveSubmittedViewpoint({
        id,
        name: title,
        area: "Uploaded viewpoint",
        latitude,
        longitude,
        note: submittedDescriptionText,
        description: descriptionJson,
        image: uploaded.publicUrl,
        photoName: photo.name,
        lightingAstronomy: selectedCategories,
      });
      router.push(`/viewpoints/${id}`);
    } catch (submitError) {
      setError(getFriendlyUploadError(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  if (!hydrated || !signedIn) return null;

  return (
    <main className="upload-shell">
      <header className="upload-header">
        <Link className="wordmark" href="/map" aria-label="ViewFinder map">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>viewfinder</span>
        </Link>
        <Link className="upload-back" href="/map">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
      </header>

      <div className="upload-layout">
        <div className="upload-heading">
          <p className="eyebrow">Share a good find</p>
          <h1>Add your viewpoint</h1>
          <p>One photo, a little context, and the place that made you stop.</p>
        </div>

        <form className="upload-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Title</span>
            <Input name="title" placeholder="Name this view" required maxLength={80} />
          </label>

          <label className="field">
            <span>Description</span>
            <RichTextEditor value={description} onChange={setDescription} />
          </label>

          <fieldset className="lighting-astronomy-fields">
            <legend>Lighting &amp; astronomy</legend>
            <p>
              Tags are suggested from your description. Review or change them
              before publishing.
            </p>
            <div className="lighting-astronomy-options">
              {lightingAstronomyCategories.map((category) => {
                const checked =
                  categoryOverrides[category.value] ??
                  suggestedCategories.includes(category.value);
                return (
                  <label key={category.value}>
                    <input
                      checked={checked}
                      onChange={() =>
                        setCategoryOverrides((current) => ({
                          ...current,
                          [category.value]: !checked,
                        }))
                      }
                      type="checkbox"
                    />
                    <span>{category.label}</span>
                    {suggestedCategories.includes(category.value) && (
                      <small>Suggested</small>
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="photo-field">
            <span>Photo</span>
            <input
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp"
              className="photo-input"
              id="viewpoint-photo"
              name="photo"
              onChange={handlePhoto}
              type="file"
            />
            <label className={preview ? "photo-preview" : "photo-drop"} htmlFor="viewpoint-photo">
              {preview ? (
                <>
                  {/* The preview is intentionally local and revoked when replaced/unmounted. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img alt="Selected viewpoint preview" src={preview} />
                  <span>Change photo</span>
                </>
              ) : (
                <>
                  <ImagePlus size={26} aria-hidden="true" />
                  <strong>{readingPhoto ? "Reading photo…" : "Choose a photo"}</strong>
                  <span>{readingPhoto ? "Checking the image" : "PNG, JPG, or WEBP · up to 10 MB"}</span>
                </>
              )}
            </label>
          </div>

          <fieldset className="location-fields">
            <legend><MapPin size={15} aria-hidden="true" /> Location</legend>
            <label className="field">
              <span>Latitude</span>
              <Input name="latitude" inputMode="decimal" placeholder="38.9717" required step="any" type="number" />
            </label>
            <label className="field">
              <span>Longitude</span>
              <Input name="longitude" inputMode="decimal" placeholder="-95.2353" required step="any" type="number" />
            </label>
          </fieldset>

          {error && <p className="form-error" role="alert">{error}</p>}

          <Button className="upload-submit" disabled={submitting || readingPhoto} type="submit">
            {submitting ? (
              <>
                <LoaderCircle className="spinner" size={17} aria-hidden="true" />
                <span>Submitting…</span>
              </>
            ) : (
              <>
                <span>Publish viewpoint</span>
                <span aria-hidden="true">↗</span>
              </>
            )}
          </Button>
        </form>
      </div>
    </main>
  );
}
