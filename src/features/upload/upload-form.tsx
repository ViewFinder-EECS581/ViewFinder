"use client";

import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Square,
  Video,
} from "lucide-react";
import { Marker, type MapRef } from "react-map-gl/maplibre";
import { Button } from "@/components/ui/button";
import { BaseMap } from "@/features/map/base-map";
import { geolocationErrorMessage, parseCoordinates } from "@/features/map/near-me";
import { Input } from "@/components/ui/input";
import { useAuthSession } from "@/lib/auth-session";
import { categoryGroups, type CategoryValue } from "@/lib/categories";
import { suggestLightingAstronomyCategories } from "@/features/map/lighting-astronomy-filter";
import {
  MAX_PHOTOS_PER_VIEWPOINT,
  MAX_VIDEO_BYTES,
  MEDIA_ACCEPT,
  getFriendlyUploadError,
  normalizeMediaMimeType,
  validateMedia,
} from "@/features/upload/upload-service";
import { DuplicateNotice } from "@/features/upload/duplicate-notice";
import type { ExistingViewpoint } from "@/features/upload/find-existing-viewpoint";
import { MediaGallery } from "@/features/viewpoints/media-gallery";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { extractPhotoMetadata, type PhotoMetadata } from "@/features/upload/exif";
import { RichTextEditor, type JSONContent } from "@/features/upload/rich-text-editor";
import {
  richTextText,
  sanitizeRichTextJson,
} from "@/features/viewpoints/rich-text";
import {
  AREA_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  validateViewpointInput,
  type ValidViewpointInput,
  type ViewpointField,
  type ViewpointFieldErrors,
} from "@/lib/validation/viewpoint";

const MAX_RECORDING_DURATION_MS = 10_000;
const RECORDING_MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

type SelectedMedia = { file: File; url: string; isVideo: boolean };

async function uploadFile(file: File): Promise<string> {
  const uploadData = new FormData();
  uploadData.append("media", file);
  const response = await fetch("/api/upload", { method: "POST", body: uploadData });
  const uploaded = (await response.json()) as
    | { path: string; publicUrl: string }
    | { error: string };
  if (!response.ok) {
    throw new Error("error" in uploaded ? uploaded.error : "The media upload failed.");
  }
  if (!("path" in uploaded)) {
    throw new Error("The media upload did not return a file path.");
  }
  return uploaded.path;
}

// All or nothing: if one file fails, remove the ones already stored.
async function uploadAll(files: File[]): Promise<string[]> {
  const paths: string[] = [];
  try {
    for (const file of files) paths.push(await uploadFile(file));
  } catch (error) {
    if (paths.length) {
      await createSupabaseBrowserClient()
        .storage.from(process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "viewpoints")
        .remove(paths)
        .catch(() => undefined);
    }
    throw error;
  }
  return paths;
}

type FormField = ViewpointField | "media";
type FormFieldErrors = Partial<Record<FormField, string>>;

// Visual order of the fields, so focus lands on the first problem a sighted
// user would see, and the element to focus for each one.
const FIELD_FOCUS_TARGETS: [FormField, string][] = [
  ["title", "[name='title']"],
  ["description", ".rich-text-editor-content"],
  ["media", "#viewpoint-media"],
  ["latitude", "[name='latitude']"],
  ["longitude", "[name='longitude']"],
  ["area", "[name='area']"],
];

type ServerCheck =
  | { ok: true; value: ValidViewpointInput }
  | { ok: false; fieldErrors: ViewpointFieldErrors }
  | { ok: false; duplicate: ExistingViewpoint };

// The server is the authoritative check; the client-side pass only gives
// faster feedback. Field errors come back as data, anything else throws.
async function checkViewpointOnServer(input: Record<string, unknown>): Promise<ServerCheck> {
  let response: Response;
  try {
    response = await fetch("/api/viewpoints/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    // Keep viewpoint validation errors separate from media storage errors.
    throw new Error("We couldn't reach ViewFinder. Check your connection and try again.");
  }

  const body = (await response.json().catch(() => ({}))) as {
    viewpoint?: ValidViewpointInput;
    error?: string;
    fieldErrors?: ViewpointFieldErrors;
    duplicate?: ExistingViewpoint;
  };
  if (response.status === 409 && body.duplicate) {
    return { ok: false, duplicate: body.duplicate };
  }
  if (response.status === 422 && body.fieldErrors) {
    return { ok: false, fieldErrors: body.fieldErrors };
  }
  if (!response.ok || !body.viewpoint) {
    throw new Error(body.error ?? "We couldn't check this viewpoint. Try again.");
  }
  return { ok: true, value: body.viewpoint };
}

// Rendered inside each field's <label>, so it is aria-hidden to keep it out of
// the input's accessible name; aria-describedby still reads it, because
// directly referenced content is announced even when aria-hidden.
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p aria-hidden="true" className="form-error" id={id}>
      {message}
    </p>
  );
}

export function UploadForm() {
  const router = useRouter();
  const auth = useAuthSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRequest = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordingTimeoutRef = useRef<number | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingSizeRef = useRef(0);
  const recordingTooLargeRef = useRef(false);
  const recordingFailedRef = useRef(false);
  const mountedRef = useRef(false);
  // Either up to MAX_PHOTOS_PER_VIEWPOINT photos (first is the cover) or one video.
  const [media, setMedia] = useState<SelectedMedia[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const mediaKind = media[0]?.isVideo ? "video" : "photo";
  const mediaUrlsRef = useRef<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [readingMedia, setReadingMedia] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<ExistingViewpoint | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const mapRef = useRef<MapRef>(null);
  const pin = parseCoordinates(latitude, longitude);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [capturedAt, setCapturedAt] = useState("");
  const [metadataNote, setMetadataNote] = useState("");
  // Whether the current field values came from the photo (not typed by the
  // user), so a later photo without EXIF can clear them without ever wiping
  // something the user entered themselves.
  const locationFromPhoto = useRef(false);
  const timeFromPhoto = useRef(false);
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
  const [categoryOverrides, setCategoryOverrides] = useState<Partial<Record<CategoryValue, boolean>>>({});
  const selectedCategories = useMemo(() => categoryGroups.flatMap((group) =>
    group.categories
      .filter(({ value }) => categoryOverrides[value] ?? (
        group.value === "lighting-astronomy" && suggestedCategories.includes(value as never)
      ))
      .map(({ value }) => value),
  ), [categoryOverrides, suggestedCategories]);

  useEffect(() => {
    if (auth.status === "signed-out") {
      router.replace("/login?next=/upload");
    }
  }, [auth.status, router]);

  // Free preview URLs as files are removed or replaced, and on unmount.
  useEffect(() => {
    const urls = media.map(({ url }) => url);
    mediaUrlsRef.current
      .filter((url) => !urls.includes(url))
      .forEach((url) => URL.revokeObjectURL(url));
    mediaUrlsRef.current = urls;
  }, [media]);

  useEffect(() => {
    return () => mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mediaRequest.current += 1;
      if (recordingTimeoutRef.current !== null) {
        window.clearTimeout(recordingTimeoutRef.current);
      }
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  function clearFieldError(field: FormField) {
    // Returning the same object skips a re-render when there's nothing to clear.
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function showFieldErrors(form: HTMLFormElement, errors: FormFieldErrors) {
    setFieldErrors(errors);
    // Focus the first invalid field so keyboard and screen-reader users land on the problem.
    const first = FIELD_FOCUS_TARGETS.find(([field]) => errors[field]);
    if (first) form.querySelector<HTMLElement>(first[1])?.focus();
  }

  // keepTyped: leave alone anything the user entered themselves.
  function applyMetadata(metadata: PhotoMetadata, keepTyped = false) {
    const { latitude: lat, longitude: lng } = metadata;
    if (keepTyped && !locationFromPhoto.current && (latitude || longitude)) {
      if (timeFromPhoto.current || !capturedAt) {
        setCapturedAt(metadata.capturedAt ?? "");
        timeFromPhoto.current = Boolean(metadata.capturedAt);
      }
      return;
    }
    const hasLocation = lat !== undefined && lng !== undefined;

    if (hasLocation) {
      placePin(lat, lng, true);
      locationFromPhoto.current = true;
    } else if (locationFromPhoto.current) {
      // The previous photo filled these in; this one has nothing to offer.
      setLatitude("");
      setLongitude("");
      locationFromPhoto.current = false;
    }

    if (keepTyped && !timeFromPhoto.current && capturedAt) {
      // Keep the typed date.
    } else if (metadata.capturedAt) {
      setCapturedAt(metadata.capturedAt);
      timeFromPhoto.current = true;
    } else if (timeFromPhoto.current) {
      setCapturedAt("");
      timeFromPhoto.current = false;
    }

    setMetadataNote(
      hasLocation
        ? "Location filled in from the photo's GPS data. Adjust it if it isn't right."
        : "No GPS data found in photo; please place a pin on the map",
    );
  }

  function placePin(lat: number, lng: number, recenter = false) {
    locationFromPhoto.current = false;
    setMetadataNote("");
    clearFieldError("latitude");
    clearFieldError("longitude");
    setLatitude(lat.toFixed(5));
    setLongitude(lng.toFixed(5));
    if (recenter) mapRef.current?.jumpTo({ center: [lng, lat] });
  }

  function changeCoordinate(field: "latitude" | "longitude", value: string) {
    const next = { latitude, longitude, [field]: value };
    locationFromPhoto.current = false;
    setMetadataNote("");
    (field === "latitude" ? setLatitude : setLongitude)(value);
    const check = validateViewpointInput(next);
    const message = value && !check.ok ? check.fieldErrors[field] : undefined;
    setFieldErrors((current) => ({ ...current, [field]: message }));
    const parsed = parseCoordinates(next.latitude, next.longitude);
    if (parsed.ok) {
      mapRef.current?.jumpTo({ center: [parsed.value.longitude, parsed.value.latitude] });
    }
  }

  function centerOnMyLocation() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("This browser can't share your location. Place a pin or enter coordinates.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        placePin(coords.latitude, coords.longitude, true);
      },
      (failure) => {
        setLocating(false);
        setLocationError(geolocationErrorMessage(failure.code));
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function clearPhotoDerivedMetadata() {
    if (locationFromPhoto.current) {
      setLatitude("");
      setLongitude("");
      locationFromPhoto.current = false;
    }
    if (timeFromPhoto.current) {
      setCapturedAt("");
      timeFromPhoto.current = false;
    }
    setMetadataNote("Location isn't read from videos. Place a pin on the map or enter the location below.");
  }

  // Photos are added to the selection; a video replaces it.
  async function handleMediaFiles(files: File[]) {
    if (!files.length) return;
    const requestId = ++mediaRequest.current;
    setError("");
    clearFieldError("media");
    setReadingMedia(true);

    const photos: File[] = [];
    const videos: File[] = [];
    const problems: string[] = [];
    try {
      for (const file of files) {
        try {
          const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
          const type = validateMedia(header, file.type, file.size);
          (type.startsWith("video/") ? videos : photos).push(file);
        } catch (validationError) {
          const message =
            validationError instanceof Error
              ? validationError.message
              : "Choose a valid photo or video.";
          problems.push(files.length > 1 ? `${file.name}: ${message}` : message);
        }
      }
      if (requestId !== mediaRequest.current) return;

      if (videos.length && files.length > 1) {
        problems.push("A video must be uploaded on its own. Choose one video, or only photos.");
      } else if (videos.length) {
        clearPhotoDerivedMetadata();
        setMedia([{ file: videos[0], url: URL.createObjectURL(videos[0]), isVideo: true }]);
        setPreviewIndex(0);
      } else if (photos.length) {
        const current = mediaKind === "video" ? [] : media;
        const room = MAX_PHOTOS_PER_VIEWPOINT - current.length;
        if (photos.length > room) {
          problems.push(`A viewpoint can have up to ${MAX_PHOTOS_PER_VIEWPOINT} photos.`);
        }
        const added = photos.slice(0, room);
        // Location and time come from the cover, so only a new cover sets them.
        const metadata =
          !current.length && added.length
            ? await extractPhotoMetadata(await added[0].arrayBuffer())
            : null;
        if (requestId !== mediaRequest.current) return;
        if (added.length) {
          setMedia([
            ...current,
            ...added.map((file) => ({ file, url: URL.createObjectURL(file), isVideo: false })),
          ]);
          setPreviewIndex(current.length);
          if (metadata) applyMetadata(metadata);
        }
      }

      if (problems.length) {
        setFieldErrors((errors) => ({ ...errors, media: problems.join(" ") }));
      }
    } catch {
      if (requestId !== mediaRequest.current) return;
      setFieldErrors((errors) => ({ ...errors, media: "Choose a valid photo or video." }));
    } finally {
      if (requestId === mediaRequest.current) setReadingMedia(false);
    }
  }

  async function removePhoto(index: number) {
    const remaining = media.filter((_, position) => position !== index);
    setMedia(remaining);
    setPreviewIndex(Math.max(0, Math.min(index, remaining.length - 1)));
    clearFieldError("media");
    if (!remaining.length) {
      setMetadataNote("");
      return;
    }
    if (index === 0) {
      const requestId = ++mediaRequest.current;
      setReadingMedia(true);
      try {
        const metadata = await extractPhotoMetadata(await remaining[0].file.arrayBuffer());
        if (requestId === mediaRequest.current) applyMetadata(metadata, true);
      } finally {
        if (requestId === mediaRequest.current) setReadingMedia(false);
      }
    }
  }

  function handleMediaChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const files = Array.from(input.files ?? []);
    // Reset so the same file can be picked again after removing it.
    input.value = "";
    void handleMediaFiles(files);
  }

  function stopCameraStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function startRecording() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera recording is not available in this browser.");
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setError("Video recording is not supported in this browser.");
      return;
    }

    setRequestingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const mimeType = RECORDING_MIME_TYPES.find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      recorderRef.current = recorder;
      recordingChunksRef.current = [];
      recordingSizeRef.current = 0;
      recordingTooLargeRef.current = false;
      recordingFailedRef.current = false;
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        const nextSize = recordingSizeRef.current + event.data.size;
        if (nextSize > MAX_VIDEO_BYTES) {
          recordingTooLargeRef.current = true;
          stopRecording();
          return;
        }
        recordingChunksRef.current.push(event.data);
        recordingSizeRef.current = nextSize;
      };
      recorder.onerror = () => {
        recordingFailedRef.current = true;
        setError("The video recording was interrupted. Try again.");
      };
      recorder.onstop = () => {
        if (recordingTimeoutRef.current !== null) {
          window.clearTimeout(recordingTimeoutRef.current);
          recordingTimeoutRef.current = null;
        }
        recorderRef.current = null;
        stopCameraStream();
        setRecording(false);

        if (recordingFailedRef.current) return;
        if (recordingTooLargeRef.current) {
          setError("The recording exceeded the 50 MB limit. Try a shorter video.");
          return;
        }
        const chunks = recordingChunksRef.current;
        if (!chunks.length) {
          setError("No video data was recorded. Try again.");
          return;
        }
        const recordedType = normalizeMediaMimeType(
          recorder.mimeType || chunks[0].type,
        );
        if (recordedType !== "video/mp4" && recordedType !== "video/webm") {
          setError("This browser could not create a supported MP4 or WebM video.");
          return;
        }
        const extension = recordedType === "video/mp4" ? "mp4" : "webm";
        const recordedFile = new File(
          chunks,
          `viewfinder-recording-${Date.now()}.${extension}`,
          { type: recordedType },
        );
        void handleMediaFiles([recordedFile]);
      };

      recorder.start(250);
      setRecording(true);
      recordingTimeoutRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, MAX_RECORDING_DURATION_MS);
    } catch (cameraError) {
      stopCameraStream();
      if (!mountedRef.current) return;
      if (cameraError instanceof DOMException && cameraError.name === "NotAllowedError") {
        setError("Camera access was denied. Allow camera access to record a video.");
      } else if (cameraError instanceof DOMException && cameraError.name === "NotFoundError") {
        setError("No camera was found. Choose an existing video file instead.");
      } else {
        setError("Couldn't start video recording. Check camera access and try again.");
      }
    } finally {
      if (mountedRef.current) setRequestingCamera(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setDuplicate(null);

    const input = {
      title: String(new FormData(form).get("title") ?? ""),
      area: String(new FormData(form).get("area") ?? ""),
      description,
      latitude,
      longitude,
    };
    const clientCheck = validateViewpointInput(input);
    const clientErrors: FormFieldErrors = clientCheck.ok ? {} : { ...clientCheck.fieldErrors };
    if (!media.length) clientErrors.media = "Add a photo or video to continue.";
    if (!clientCheck.ok || !media.length) {
      showFieldErrors(form, clientErrors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      // Server check runs before the media upload so a rejected viewpoint
      // never leaves an orphaned file in storage.
      const serverCheck = await checkViewpointOnServer(input);
      if (!serverCheck.ok) {
        if ("duplicate" in serverCheck) {
          setDuplicate(serverCheck.duplicate);
          return;
        }
        showFieldErrors(form, serverCheck.fieldErrors);
        return;
      }
      // Save what the server approved, not the client's own copy.
      const { title, area, description: descriptionJson } = serverCheck.value;
      const { latitude, longitude } = serverCheck.value;

      const paths = await uploadAll(media.map(({ file }) => file));

      const saveResponse = await fetch("/api/viewpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          area,
          description: descriptionJson,
          latitude,
          longitude,
          mediaPath: paths[0],
          photoName: media[0].file.name,
          extraPhotos: paths.slice(1).map((mediaPath, index) => ({
            mediaPath,
            photoName: media[index + 1].file.name,
          })),
          capturedAt,
          categories: selectedCategories,
        }),
      });
      const saved = (await saveResponse.json()) as {
        viewpoint?: { id: string };
        error?: string;
        duplicate?: ExistingViewpoint;
      };
      if (saved.duplicate) {
        setDuplicate(saved.duplicate);
        return;
      }
      if (!saveResponse.ok || !saved.viewpoint?.id) {
        throw new Error(saved.error ?? "The viewpoint could not be saved.");
      }
      router.push(`/viewpoints/${saved.viewpoint.id}`);
    } catch (submitError) {
      setError(getFriendlyUploadError(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  if (auth.status === "loading" || auth.status === "signed-out") return null;
  if (auth.status === "error") {
    return (
      <main className="upload-shell">
        <p className="form-error" role="alert">{auth.error}</p>
      </main>
    );
  }

  return (
    <main className="upload-shell">
      <header className="upload-header">
        <Link className="wordmark" href="/map" aria-label="ViewFinder map">
          <span className="brand-mark" aria-hidden="true">
            <MapPin size={14} strokeWidth={1.7} />
          </span>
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
          <p>A photo or video, a little context, and the place that made you stop.</p>
        </div>

        <form className="upload-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Title</span>
            <Input
              name="title"
              placeholder="Name this view"
              required
              maxLength={TITLE_MAX_LENGTH}
              aria-invalid={fieldErrors.title ? true : undefined}
              aria-describedby={fieldErrors.title ? "title-error" : undefined}
              onChange={() => clearFieldError("title")}
            />
            <FieldError id="title-error" message={fieldErrors.title} />
          </label>

          <div className="field">
            <span>Description</span>
            <RichTextEditor
              value={description}
              onChange={(value) => {
                clearFieldError("description");
                setDescription(value);
              }}
            />
            <FieldError id="description-error" message={fieldErrors.description} />
          </div>

          <div className="category-groups" aria-label="Viewpoint categories">
            {categoryGroups.map((group) => (
              <fieldset className="lighting-astronomy-fields" key={group.value}>
                <legend>{group.label}</legend>
                {group.value === "lighting-astronomy" && (
                  <p>Suggestions are based on your description. You can change them before publishing.</p>
                )}
                <div className="lighting-astronomy-options">
                  {group.categories.map((category) => {
                    const checked = categoryOverrides[category.value] ?? (
                      group.value === "lighting-astronomy" &&
                      suggestedCategories.includes(category.value as never)
                    );
                    const suggested = group.value === "lighting-astronomy" &&
                      suggestedCategories.includes(category.value as never);
                    return (
                      <label key={category.value}>
                        <input
                          checked={checked}
                          onChange={() => setCategoryOverrides((current) => ({
                            ...current,
                            [category.value]: !checked,
                          }))}
                          type="checkbox"
                        />
                        <span>{category.label}</span>
                        {suggested && <small>Suggested</small>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <div className="photo-field">
            <span>Photos or video</span>
            <input
              ref={fileInputRef}
              accept={MEDIA_ACCEPT}
              aria-label="Choose photos or a video"
              aria-invalid={fieldErrors.media ? true : undefined}
              aria-describedby={fieldErrors.media ? "media-error" : undefined}
              className="photo-input"
              disabled={submitting || readingMedia || requestingCamera || recording}
              id="viewpoint-media"
              multiple
              name="media"
              onChange={handleMediaChange}
              type="file"
            />
            {media.length ? (
              <div className="grid gap-2">
                <MediaGallery
                  index={previewIndex}
                  items={media.map(({ url, isVideo }, index) => ({
                    src: url,
                    isVideo,
                    alt: isVideo
                      ? "Selected video preview"
                      : `Selected photo ${index + 1} of ${media.length}`,
                  }))}
                  label="Selected media"
                  onIndexChange={setPreviewIndex}
                />
                <div className="flex flex-wrap items-center gap-4">
                  <label className="media-change" htmlFor="viewpoint-media">
                    {mediaKind === "video" ? "Change media" : "Add more photos"}
                  </label>
                  {mediaKind === "photo" && (
                    <button
                      className="media-change"
                      disabled={submitting || readingMedia}
                      onClick={() => void removePhoto(previewIndex)}
                      type="button"
                    >
                      Remove this photo
                    </button>
                  )}
                </div>
                {mediaKind === "photo" && (
                  <p className="upload-hint">
                    {media.length} of {MAX_PHOTOS_PER_VIEWPOINT} photos. The first one is the cover.
                  </p>
                )}
              </div>
            ) : (
              <label className="photo-drop" htmlFor="viewpoint-media">
                <ImagePlus size={26} aria-hidden="true" />
                <strong>{readingMedia ? "Checking media…" : "Choose photos or a video"}</strong>
                <span>
                  {readingMedia
                    ? "Checking the file"
                    : "Up to 10 photos (PNG, JPG, WEBP, 10 MB each) or one video (MP4, WebM, 50 MB)"}
                </span>
              </label>
            )}
            <div className="record-controls">
              <button
                aria-pressed={recording}
                className="record-button"
                disabled={submitting || readingMedia || requestingCamera}
                onClick={recording ? stopRecording : startRecording}
                type="button"
              >
                {recording ? (
                  <Square size={15} aria-hidden="true" />
                ) : (
                  <Video size={16} aria-hidden="true" />
                )}
                <span>
                  {requestingCamera
                    ? "Requesting camera…"
                    : recording
                      ? "Stop recording"
                      : "Record a video"}
                </span>
              </button>
              <p className="upload-hint">
                In-app videos are silent and stop automatically after 10 seconds.
                Videos keep their location data.
              </p>
            </div>
            {/* Not inside a <label>, and media errors appear after an async
                file read without moving focus, so this one announces itself. */}
            {fieldErrors.media && (
              <p className="form-error" id="media-error" role="alert">{fieldErrors.media}</p>
            )}
          </div>

          <fieldset className="location-fields">
            <legend><MapPin size={15} aria-hidden="true" /> Location</legend>
            <div className="location-picker">
              <BaseMap
                center={pin.ok ? pin.value : { latitude: 38.9717, longitude: -95.2353 }}
                zoom={12}
                pitch={0}
                bearing={0}
                mapRef={mapRef}
                label="Map for choosing the viewpoint location. Click or tap to place the pin."
                onClick={(event) => placePin(event.lngLat.lat, event.lngLat.lng)}
              >
                {pin.ok && (
                  <Marker
                    anchor="bottom"
                    draggable
                    latitude={pin.value.latitude}
                    longitude={pin.value.longitude}
                    onDrag={(event) => placePin(event.lngLat.lat, event.lngLat.lng)}
                  >
                    <span aria-label="Selected location" className="map-marker" role="img">
                      <MapPin aria-hidden="true" size={18} />
                    </span>
                  </Marker>
                )}
              </BaseMap>
            </div>
            <div className="record-controls location-picker-controls">
              <button
                className="record-button"
                disabled={locating}
                onClick={centerOnMyLocation}
                type="button"
              >
                <MapPin size={16} aria-hidden="true" />
                <span>{locating ? "Finding your location…" : "Center on my current location"}</span>
              </button>
              {locationError && <p className="form-error" role="alert">{locationError}</p>}
            </div>
            <label className="field">
              <span>Latitude</span>
              <Input
                name="latitude"
                inputMode="decimal"
                placeholder="38.9717"
                required
                step="any"
                type="number"
                value={latitude}
                aria-invalid={fieldErrors.latitude ? true : undefined}
                aria-describedby={fieldErrors.latitude ? "latitude-error" : undefined}
                onChange={(event) => changeCoordinate("latitude", event.target.value)}
              />
              <FieldError id="latitude-error" message={fieldErrors.latitude} />
            </label>
            <label className="field">
              <span>Longitude</span>
              <Input
                name="longitude"
                inputMode="decimal"
                placeholder="-95.2353"
                required
                step="any"
                type="number"
                value={longitude}
                aria-invalid={fieldErrors.longitude ? true : undefined}
                aria-describedby={fieldErrors.longitude ? "longitude-error" : undefined}
                onChange={(event) => changeCoordinate("longitude", event.target.value)}
              />
              <FieldError id="longitude-error" message={fieldErrors.longitude} />
            </label>
            {metadataNote && (
              <p className="upload-hint" role="status">{metadataNote}</p>
            )}
          </fieldset>

          <label className="field">
            <span>Neighborhood or city (optional)</span>
            <Input
              name="area"
              placeholder="Lawrence, KS"
              maxLength={AREA_MAX_LENGTH}
              aria-invalid={fieldErrors.area ? true : undefined}
              aria-describedby={fieldErrors.area ? "area-error" : undefined}
              onChange={() => clearFieldError("area")}
            />
            <FieldError id="area-error" message={fieldErrors.area} />
          </label>

          <label className="field">
            <span>Date and time {mediaKind === "video" ? "recorded" : "taken"} (optional)</span>
            <Input
              name="capturedAt"
              type="datetime-local"
              value={capturedAt}
              onChange={(event) => {
                timeFromPhoto.current = false;
                setCapturedAt(event.target.value);
              }}
            />
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}
          {duplicate && <DuplicateNotice viewpoint={duplicate} />}

          <Button
            className="upload-submit"
            disabled={submitting || readingMedia || requestingCamera || recording}
            type="submit"
          >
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