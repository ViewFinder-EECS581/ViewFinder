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
import {
  ArrowLeft,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Square,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthSession } from "@/lib/auth-session";
import {
  lightingAstronomyCategories,
  type LightingAstronomyCategory,
} from "@/lib/mock-viewpoints";
import { saveSubmittedViewpoint } from "@/lib/viewpoint-store";
import { suggestLightingAstronomyCategories } from "@/features/map/lighting-astronomy-filter";
import {
  MAX_VIDEO_BYTES,
  MEDIA_ACCEPT,
  getFriendlyUploadError,
  normalizeMediaMimeType,
  validateMedia,
} from "@/features/upload/upload-service";
import { extractPhotoMetadata, type PhotoMetadata } from "@/features/upload/exif";
import { RichTextEditor, type JSONContent } from "@/features/upload/rich-text-editor";
import {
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
];

type ServerCheck =
  | { ok: true; value: ValidViewpointInput }
  | { ok: false; fieldErrors: ViewpointFieldErrors };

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
  };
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
  const [media, setMedia] = useState<File | null>(null);
  const [mediaKind, setMediaKind] = useState<"photo" | "video">("photo");
  const [preview, setPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [readingMedia, setReadingMedia] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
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
    if (auth.status === "signed-out") {
      router.replace("/?next=/upload");
    }
  }, [auth.status, router]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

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

  function applyMetadata(metadata: PhotoMetadata) {
    const { latitude: lat, longitude: lng } = metadata;
    const hasLocation = lat !== undefined && lng !== undefined;

    if (hasLocation) {
      setLatitude(String(Number(lat.toFixed(6))));
      setLongitude(String(Number(lng.toFixed(6))));
      locationFromPhoto.current = true;
    } else if (locationFromPhoto.current) {
      // The previous photo filled these in; this one has nothing to offer.
      setLatitude("");
      setLongitude("");
      locationFromPhoto.current = false;
    }

    if (metadata.capturedAt) {
      setCapturedAt(metadata.capturedAt);
      timeFromPhoto.current = true;
    } else if (timeFromPhoto.current) {
      setCapturedAt("");
      timeFromPhoto.current = false;
    }

    setMetadataNote(
      hasLocation
        ? "Location filled in from the photo's GPS data. Adjust it if it isn't right."
        : "This photo has no GPS location. Enter where it was taken below.",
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
    setMetadataNote("Videos do not include location data. Enter the location below.");
  }

  async function handleMediaFile(file: File | null) {
    const requestId = ++mediaRequest.current;
    setError("");
    clearFieldError("media");
    setMetadataNote("");
    if (!file) {
      setMedia(null);
      setPreview("");
      setMediaKind("photo");
      setReadingMedia(false);
      return;
    }

    setReadingMedia(true);
    setMedia(null);
    setPreview("");
    try {
      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const type = validateMedia(header, file.type, file.size);
      if (type.startsWith("image/")) {
        const buffer = await file.arrayBuffer();
        const metadata = await extractPhotoMetadata(buffer);
        if (requestId !== mediaRequest.current) return;
        setMedia(file);
        setMediaKind("photo");
        setPreview(URL.createObjectURL(file));
        applyMetadata(metadata);
      } else {
        if (requestId !== mediaRequest.current) return;
        clearPhotoDerivedMetadata();
        setMedia(file);
        setMediaKind("video");
        setPreview(URL.createObjectURL(file));
      }
    } catch (validationError) {
      if (requestId !== mediaRequest.current) return;
      const message =
        validationError instanceof Error
          ? validationError.message
          : "Choose a valid photo or video.";
      setFieldErrors((current) => ({ ...current, media: message }));
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      if (requestId === mediaRequest.current) setReadingMedia(false);
    }
  }

  function handleMediaChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0] ?? null;
    void handleMediaFile(file);
    if (!file) input.value = "";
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

    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const descriptionJson = sanitizeRichTextJson(description);
    const submittedDescriptionText = richTextText(descriptionJson);
    const latitude = Number(data.get("latitude"));
    const longitude = Number(data.get("longitude"));
    if (!title || !submittedDescriptionText) {
      setError("Add a title and description.");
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
        void handleMediaFile(recordedFile);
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

    const input = {
      title: String(new FormData(form).get("title") ?? ""),
      description,
      latitude,
      longitude,
    };
    const clientCheck = validateViewpointInput(input);
    const clientErrors: FormFieldErrors = clientCheck.ok ? {} : { ...clientCheck.fieldErrors };
    if (!media) clientErrors.media = "Add a photo or video to continue.";
    if (!clientCheck.ok || !media) {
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
        showFieldErrors(form, serverCheck.fieldErrors);
        return;
      }
      // Save what the server approved, not the client's own copy.
      const { title, description: descriptionJson } = serverCheck.value;
      const { latitude, longitude } = serverCheck.value;

      const uploadData = new FormData();
      uploadData.append("media", media);
      const uploadResponse = await fetch("/api/upload", {
        method: "POST",
        body: uploadData,
      });
      const uploaded = await uploadResponse.json() as
        | { path: string; publicUrl: string }
        | { error: string };
      if (!uploadResponse.ok) {
        throw new Error(
          "error" in uploaded ? uploaded.error : "The media upload failed.",
        );
      }
      if (!("publicUrl" in uploaded)) {
        throw new Error("The media upload did not return a public URL.");
      }

      const saveResponse = await fetch("/api/viewpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: descriptionJson,
          latitude,
          longitude,
          mediaPath: uploaded.path,
          photoName: media.name,
          capturedAt,
          lightingAstronomy: selectedCategories,
        }),
      });
      const saved = (await saveResponse.json()) as {
        viewpoint?: { id: string };
        error?: string;
      };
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
            <span>Photo or video</span>
            <input
              ref={fileInputRef}
              accept={MEDIA_ACCEPT}
              aria-label="Choose a photo or video"
              aria-invalid={fieldErrors.media ? true : undefined}
              aria-describedby={fieldErrors.media ? "media-error" : undefined}
              className="photo-input"
              disabled={submitting || readingMedia || requestingCamera || recording}
              id="viewpoint-media"
              name="media"
              onChange={handleMediaChange}
              type="file"
            />
            {preview ? (
              <div className={`photo-preview${mediaKind === "video" ? " video-preview" : ""}`}>
                {mediaKind === "video" ? (
                  <video
                    aria-label="Selected video preview"
                    controls
                    playsInline
                    src={preview}
                  />
                ) : (
                  // The preview is intentionally local and revoked when replaced/unmounted.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="Selected viewpoint preview" src={preview} />
                )}
                <label className="media-change" htmlFor="viewpoint-media">
                  Change media
                </label>
              </div>
            ) : (
              <label className="photo-drop" htmlFor="viewpoint-media">
                <ImagePlus size={26} aria-hidden="true" />
                <strong>{readingMedia ? "Checking media…" : "Choose a photo or video"}</strong>
                <span>
                  {readingMedia
                    ? "Checking the file"
                    : "Photos: PNG, JPG, WEBP up to 10 MB · Videos: MP4, WebM up to 50 MB"}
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
                onChange={(event) => {
                  locationFromPhoto.current = false;
                  setMetadataNote("");
                  clearFieldError("latitude");
                  setLatitude(event.target.value);
                }}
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
                onChange={(event) => {
                  locationFromPhoto.current = false;
                  setMetadataNote("");
                  clearFieldError("longitude");
                  setLongitude(event.target.value);
                }}
              />
              <FieldError id="longitude-error" message={fieldErrors.longitude} />
            </label>
            {metadataNote && (
              <p className="upload-hint" role="status">{metadataNote}</p>
            )}
          </fieldset>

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