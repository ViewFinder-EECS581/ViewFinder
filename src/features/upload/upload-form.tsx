"use client";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Square,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getFriendlyUploadError,
  MAX_RECORDING_SECONDS,
  MAX_VIDEO_BYTES,
  normalizeMediaMimeType,
  validateMedia,
} from "@/features/upload/upload-service";
import { RichTextEditor, type JSONContent } from "@/features/upload/rich-text-editor";
import { richTextText, sanitizeRichTextJson } from "@/features/viewpoints/rich-text";

type CaptureMode = "photo" | "video";

function getRecordingMimeType(): string | null {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return null;
  }
  return [
    "video/mp4",
    "video/webm;codecs=vp8",
    "video/webm;codecs=vp9",
    "video/webm",
  ].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

export function UploadForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordedBytesRef = useRef(0);
  const recordingTooLargeRef = useRef(false);
  const recordingStartedAtRef = useRef(0);
  const recordingIntervalRef = useRef<number | null>(null);
  const auth = useAuthSession();
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [preview, setPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [readingMedia, setReadingMedia] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("photo");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState("");
  const [description, setDescription] = useState<JSONContent>({
    type: "doc",
    content: [{ type: "paragraph" }],
  });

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
    const video = videoRef.current;
    if (video && cameraStream) video.srcObject = cameraStream;
    return () => {
      if (video) video.srcObject = null;
      cameraStream?.getTracks().forEach((track) => track.stop());
      if (cameraStreamRef.current === cameraStream) {
        cameraStreamRef.current = null;
      }
    };
  }, [cameraStream]);

  useEffect(() => {
    return () => {
      cameraRequestRef.current += 1;
      if (recordingIntervalRef.current !== null) {
        window.clearInterval(recordingIntervalRef.current);
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.stop();
      }
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function selectMedia(file: File | null) {
    setError("");
    if (!file) {
      setMediaFile(null);
      setMediaType("image");
      setPreview("");
      return;
    }
    setReadingMedia(true);
    setMediaFile(null);
    setPreview("");
    void file.slice(0, 16).arrayBuffer()
      .then((header) => {
        const detectedType = validateMedia(
          new Uint8Array(header),
          file.type,
          file.size,
        );
        setMediaFile(file);
        setMediaType(detectedType.startsWith("video/") ? "video" : "image");
        setPreview(URL.createObjectURL(file));
      })
      .catch((validationError: unknown) => {
        setError(
          validationError instanceof Error
            ? validationError.message
            : "Choose a valid supported photo or video.",
        );
      })
      .finally(() => setReadingMedia(false));
  }

  function handleMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (cameraOpen) closeCamera();
    selectMedia(file);
  }

  function closeCamera() {
    cameraRequestRef.current += 1;
    if (recordingIntervalRef.current !== null) {
      window.clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      recorder.stop();
    }
    mediaRecorderRef.current = null;
    recordingChunksRef.current = [];
    recordedBytesRef.current = 0;
    recordingTooLargeRef.current = false;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraOpen(false);
    setCameraStarting(false);
    setCameraReady(false);
    setCaptureMode("photo");
    setIsRecording(false);
    setRecordingSeconds(0);
  }

  async function startCamera(mode: CaptureMode) {
    if (mode === "video" && !getRecordingMimeType()) {
      setError(
        "Video recording isn't available in this browser. You can still choose an MP4 or WebM video.",
      );
      return;
    }
    setError("");
    setCaptureMode(mode);
    setCameraOpen(true);
    setCameraStarting(true);
    setCameraReady(false);
    const requestId = ++cameraRequestRef.current;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraOpen(false);
      setCameraStarting(false);
      setError(
        "Camera access isn't available here. Use a secure browser connection or choose a photo from your device.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setCameraStream(stream);
    } catch (cameraError) {
      if (requestId !== cameraRequestRef.current) return;
      setCameraOpen(false);
      const errorName =
        cameraError instanceof Error ? cameraError.name : "";
      if (errorName === "NotAllowedError" || errorName === "SecurityError") {
        setError(
          "Camera access was denied. Allow camera access in your browser settings, or choose a photo instead.",
        );
      } else if (errorName === "NotFoundError") {
        setError("No camera was found. You can choose a photo from your device instead.");
      } else {
        setError("The camera couldn't be started. You can choose a photo instead.");
      }
    } finally {
      if (requestId === cameraRequestRef.current) {
        setCameraStarting(false);
      }
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("The camera isn't ready yet. Please try again.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("The photo couldn't be captured. Please try again.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("The photo couldn't be captured. Please try again.");
        return;
      }
      selectMedia(
        new File([blob], `viewpoint-${Date.now()}.jpg`, {
          type: "image/jpeg",
        }),
      );
      closeCamera();
    }, "image/jpeg", 0.9);
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
  }

  function startRecording() {
    const stream = cameraStreamRef.current;
    const mimeType = getRecordingMimeType();
    if (!stream || !mimeType) {
      setError("Video recording isn't available. Choose an MP4 or WebM video instead.");
      return;
    }

    try {
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      recordingChunksRef.current = [];
      recordedBytesRef.current = 0;
      recordingTooLargeRef.current = false;

      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        recordedBytesRef.current += event.data.size;
        if (recordedBytesRef.current > MAX_VIDEO_BYTES) {
          recordingTooLargeRef.current = true;
          stopRecording();
          return;
        }
        recordingChunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        if (recordingIntervalRef.current !== null) {
          window.clearInterval(recordingIntervalRef.current);
          recordingIntervalRef.current = null;
        }
        setIsRecording(false);

        if (recordingTooLargeRef.current) {
          setError("The recording exceeded the 50 MB limit. Please record a shorter clip.");
          closeCamera();
          return;
        }

        const actualMimeType = normalizeMediaMimeType(recorder.mimeType || mimeType);
        const extension = actualMimeType === "video/mp4" ? "mp4" : "webm";
        const blob = new Blob(recordingChunksRef.current, {
          type: actualMimeType,
        });
        if (!blob.size) {
          setError("No video was recorded. Please try again.");
          closeCamera();
          return;
        }
        selectMedia(
          new File([blob], `viewpoint-${Date.now()}.${extension}`, {
            type: actualMimeType,
          }),
        );
        closeCamera();
      };

      recorder.onerror = () => {
        setError("The video recording failed. Please try again.");
        closeCamera();
      };

      recorder.start(250);
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      recordingIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor(
          (Date.now() - recordingStartedAtRef.current) / 1000,
        );
        setRecordingSeconds(Math.min(elapsed, MAX_RECORDING_SECONDS));
        if (elapsed >= MAX_RECORDING_SECONDS) stopRecording();
      }, 250);
    } catch {
      setError("The video recorder couldn't be started. You can choose a video instead.");
      closeCamera();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (auth.status !== "signed-in") {
      setError("Sign in before publishing a viewpoint.");
      return;
    }
    if (!mediaFile) {
      setError("Add a photo or video to continue.");
      fileInputRef.current?.focus();
      return;
    }

    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const descriptionJson = sanitizeRichTextJson(description);
    const descriptionText = richTextText(descriptionJson);
    const latitude = Number(data.get("latitude"));
    const longitude = Number(data.get("longitude"));
    if (!title || !descriptionText) {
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
      const header = new Uint8Array(
        await mediaFile.slice(0, 16).arrayBuffer(),
      );
      const mediaMimeType = validateMedia(
        header,
        mediaFile.type,
        mediaFile.size,
      );
      const extension =
        mediaMimeType === "image/jpeg" ? "jpg" : mediaMimeType.split("/")[1];
      const path = `${auth.user.id}/${crypto.randomUUID()}.${extension}`;
      const bucket =
        process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "viewpoints";
      const { error: uploadError } = await createSupabaseBrowserClient()
        .storage.from(bucket)
        .upload(path, mediaFile, {
          contentType: mediaMimeType,
          upsert: false,
        });
      if (uploadError) {
        throw new Error(`The media could not be stored: ${uploadError.message}`);
      }

      const id = crypto.randomUUID();
      const { error: insertError } = await createSupabaseBrowserClient()
        .from("viewpoints")
        .insert({
          id,
          user_id: auth.user.id,
          name: title,
          area: "Uploaded viewpoint",
          latitude,
          longitude,
          note: descriptionText,
          description: descriptionJson,
          photo_path: path,
          photo_name: mediaFile.name,
        });
      if (insertError) {
        throw new Error(`The viewpoint could not be saved: ${insertError.message}`);
      }

      router.push(`/viewpoints/${id}`);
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
          <p>A photo or short video, a little context, and the place that made you stop.</p>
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

          <div className="photo-field">
            <span>Photo or video</span>
            <input
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
              className="photo-input"
              id="viewpoint-media"
              name="media"
              onChange={handleMedia}
              type="file"
            />
            <div className="photo-actions">
              <Button
                className="camera-button"
                aria-controls="camera-capture"
                aria-expanded={cameraOpen}
                disabled={readingMedia || submitting || cameraOpen}
                onClick={() => void startCamera("photo")}
                type="button"
              >
                <Camera size={16} aria-hidden="true" />
                <span>Take a photo</span>
              </Button>
              <Button
                className="camera-button"
                aria-controls="camera-capture"
                aria-expanded={cameraOpen && captureMode === "video"}
                disabled={readingMedia || submitting || cameraOpen}
                onClick={() => void startCamera("video")}
                type="button"
              >
                <Video size={16} aria-hidden="true" />
                <span>Record a video</span>
              </Button>
              <span className="camera-hint">
                Camera access is requested when you start. Recordings are silent.
              </span>
            </div>
            {preview ? (
              <div className="photo-preview">
                {mediaType === "video" ? (
                  <video
                    aria-label="Selected video preview"
                    controls
                    playsInline
                    preload="metadata"
                    src={preview}
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img alt="Selected viewpoint preview" src={preview} />
                )}
                <button
                  className="change-media"
                  onClick={() => fileInputRef.current?.click()}
                  type="button"
                >
                  Change media
                </button>
              </div>
            ) : (
              <label className="photo-drop" htmlFor="viewpoint-media">
                {readingMedia ? (
                  <>
                    <ImagePlus size={26} aria-hidden="true" />
                    <strong>Checking media…</strong>
                  </>
                ) : (
                <>
                  <ImagePlus size={26} aria-hidden="true" />
                  <strong>Choose a photo or video</strong>
                  <span>Select an existing image, MP4, or WebM clip</span>
                </>
                )}
              </label>
            )}
            <p className="photo-format-hint">
              Photos: PNG, JPG, or WEBP · up to 10 MB. Videos: MP4 or WebM · up to 50 MB.
              In-app recordings are silent and stop at 10 seconds.
            </p>
            {cameraOpen && (
              <div className="camera-capture" id="camera-capture">
                <div className="camera-preview">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    onLoadedMetadata={() => setCameraReady(true)}
                    playsInline
                    aria-label="Live camera preview"
                  />
                  {!cameraReady && (
                    <p className="camera-status" role="status">
                      {cameraStarting
                        ? "Waiting for camera access…"
                        : "Starting camera preview…"}
                    </p>
                  )}
                  {isRecording && (
                    <p className="recording-status" role="status">
                      Recording {recordingSeconds} of {MAX_RECORDING_SECONDS} seconds
                    </p>
                  )}
                </div>
                <div className="camera-controls">
                  <Button
                    className="camera-cancel"
                    onClick={closeCamera}
                    type="button"
                  >
                    Cancel
                  </Button>
                  {captureMode === "photo" ? (
                    <Button
                      className="camera-capture-button"
                      disabled={!cameraReady || cameraStarting}
                      onClick={capturePhoto}
                      type="button"
                    >
                      Capture photo
                    </Button>
                  ) : isRecording ? (
                    <Button
                      className="record-stop"
                      onClick={stopRecording}
                      type="button"
                    >
                      <Square size={14} aria-hidden="true" />
                      Stop recording
                    </Button>
                  ) : (
                    <Button
                      className="camera-capture-button"
                      disabled={!cameraReady || cameraStarting}
                      onClick={startRecording}
                      type="button"
                    >
                      <Video size={16} aria-hidden="true" />
                      Record up to 10 seconds
                    </Button>
                  )}
                </div>
              </div>
            )}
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

          <Button
            className="upload-submit"
            disabled={submitting || readingMedia || cameraOpen}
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
