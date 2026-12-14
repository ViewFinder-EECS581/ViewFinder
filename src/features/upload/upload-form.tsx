/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/upload/upload-form.tsx
 * Description: The Add a viewpoint page. It collects a title, rich text description, photos or a recorded video, a map pin with coordinates, optional area and capture time, and categories, then validates, checks for duplicates, uploads the media and saves the viewpoint.
 * Inputs: Signed-in user state from useAuthSession, typed form fields, selected media files, camera stream and MediaRecorder events, EXIF metadata from photos, and geolocation results.
 * Outputs: Renders the upload form; posts to /api/upload, /api/viewpoints/validate and /api/viewpoints; navigates to the saved viewpoint or shows field, media and duplicate messages.
 * Author: Ibaad Khatib
 * Collaborators: Zain Cheema, Aiman Boullaouz, Heidi Schieb, Alice Mungamuri, Audrey Facer, Lily Tran
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, MapLibre GL JS and react-map-gl documentation, Lucide icons documentation
 * Creation date: 2026-11-19
 */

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

// Block: in-app recording limit of ten seconds, the most a silent clip may run.
const MAX_RECORDING_DURATION_MS = 10_000;
// Block: MediaRecorder types to try in order; the first one the browser supports is used.
const RECORDING_MIME_TYPES = [
  // Preferred first: H.264 MP4 plays on the most devices, so it is tried before the other types.
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

// Block: one selected file with its preview URL and whether it is a video.
type SelectedMedia = { file: File; url: string; isVideo: boolean };

// Block: posts one file to the media upload route and returns the storage path it was saved under.
async function uploadFile(file: File): Promise<string> {
  // Build multipart form data so the file goes up as a binary upload.
  const uploadData = new FormData();
  // Attach the file under the field name the upload route reads.
  uploadData.append("media", file);
  // Send the file to the server upload route; the server stores it and replies with a path.
  const response = await fetch("/api/upload", { method: "POST", body: uploadData });
  // Read the JSON reply, which is either a stored path or an error message.
  const uploaded = (await response.json()) as
    | { path: string; publicUrl: string }
    | { error: string };
  // Non-2xx response: surface the server's error text, or a generic fallback.
  if (!response.ok) {
    // Use the server's error message when it sent one, otherwise a generic failure message.
    throw new Error("error" in uploaded ? uploaded.error : "The media upload failed.");
  }
  // Guard against a success reply that lacks the path, so a missing file is never recorded.
  if (!("path" in uploaded)) {
    // Treat a reply without a path as a failure so the form does not save a viewpoint with no media.
    throw new Error("The media upload did not return a file path.");
  }
  // Return the storage path, which the save request records for this file.
  return uploaded.path;
}

// All or nothing: if one file fails, remove the ones already stored.
// Block: uploads every file in order; if one fails, the files already stored are removed.
async function uploadAll(files: File[]): Promise<string[]> {
  // Storage paths of files uploaded so far, kept so they can be cleaned up if a later one fails.
  const paths: string[] = [];
  // Begin the upload loop; any failure inside it falls through to the cleanup below.
  try {
    // Upload one file at a time in the order the user chose them.
    for (const file of files) paths.push(await uploadFile(file));
  // A file failed: delete the files that already uploaded so no orphans are left in storage.
  } catch (error) {
    // Skip the cleanup request when nothing has been uploaded yet.
    if (paths.length) {
      // Browser Supabase client, used here only to reach the storage bucket for the deletion.
      await createSupabaseBrowserClient()
        // Bucket name comes from the env var, falling back to the viewpoints bucket.
        .storage.from(process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "viewpoints")
        // Delete every file already stored in a single request.
        .remove(paths)
        // Ignore cleanup errors so the user sees the original upload failure, not a cleanup failure.
        .catch(() => undefined);
    }
    // Rethrow the original error so the caller shows the correct message.
    throw error;
  }
  // All files uploaded; return their storage paths in the order they were chosen.
  return paths;
}

// Block: names of form fields that can carry a validation error, including the media picker.
type FormField = ViewpointField | "media";
// Block: per-field error messages; a missing key means that field has no error.
type FormFieldErrors = Partial<Record<FormField, string>>;

// Visual order of the fields, so focus lands on the first problem a sighted
// user would see, and the element to focus for each one.
// Block: field-to-element map in visual order, used to focus the first field with a problem.
const FIELD_FOCUS_TARGETS: [FormField, string][] = [
  ["title", "[name='title']"],
  ["description", ".rich-text-editor-content"],
  ["media", "#viewpoint-media"],
  ["latitude", "[name='latitude']"],
  ["longitude", "[name='longitude']"],
  // Area is last on the form, so it is focused last when several fields fail.
  ["area", "[name='area']"],
];

// Block: server validation result: a valid value, field errors, or an existing duplicate viewpoint.
type ServerCheck =
  // Server accepted the viewpoint; value holds the normalized fields that will be saved.
  | { ok: true; value: ValidViewpointInput }
  // Server rejected some fields; the errors are shown inline next to those fields.
  | { ok: false; fieldErrors: ViewpointFieldErrors }
  // Server found an existing viewpoint at this place; the user is shown that one instead.
  | { ok: false; duplicate: ExistingViewpoint };

// The server is the authoritative check; the client-side pass only gives
// faster feedback. Field errors come back as data, anything else throws.
// Block: asks the server to validate the input and check for duplicates before anything is uploaded.
async function checkViewpointOnServer(input: Record<string, unknown>): Promise<ServerCheck> {
  // Declared outside the try so the code below can read the response after the request.
  let response: Response;
  // Wrap the network call so a dropped connection is reported as a connection problem.
  try {
    // POST the form fields to the validation route.
    response = await fetch("/api/viewpoints/validate", {
      method: "POST",
      // Tell the server the body is JSON so it parses it correctly.
      headers: { "Content-Type": "application/json" },
      // Serialize the form input as the request body.
      body: JSON.stringify(input),
    });
  // A network failure is not a server verdict, so it is reported separately from field errors.
  } catch {
    // Keep viewpoint validation errors separate from media storage errors.
    // Shown as a connection error, kept apart from validation messages for the fields.
    throw new Error("We couldn't reach ViewFinder. Check your connection and try again.");
  }

  // Read the JSON reply; if the body is not JSON, fall back to an empty object.
  const body = (await response.json().catch(() => ({}))) as {
    viewpoint?: ValidViewpointInput;
    error?: string;
    fieldErrors?: ViewpointFieldErrors;
    duplicate?: ExistingViewpoint;
  };
  // A 409 with a duplicate object means a matching viewpoint already exists.
  if (response.status === 409 && body.duplicate) {
    // Hand the existing viewpoint back so the form can link the user to it.
    return { ok: false, duplicate: body.duplicate };
  }
  // A 422 is a validation failure; return the per-field messages the server sent.
  if (response.status === 422 && body.fieldErrors) {
    // Return the server's field messages so they can be shown on the matching fields.
    return { ok: false, fieldErrors: body.fieldErrors };
  }
  // Any other failure, or a success without a viewpoint, is treated as an error to show.
  if (!response.ok || !body.viewpoint) {
    // Use the server's error text when present, otherwise a generic retry message.
    throw new Error(body.error ?? "We couldn't check this viewpoint. Try again.");
  }
  // Accepted: return the server's normalized viewpoint, which is what gets saved.
  return { ok: true, value: body.viewpoint };
}

// Rendered inside each field's <label>, so it is aria-hidden to keep it out of
// the input's accessible name; aria-describedby still reads it, because
// directly referenced content is announced even when aria-hidden.
// Block: inline error text under a field; hidden from assistive tech so it does not join the name.
function FieldError({ id, message }: { id: string; message?: string }) {
  // Render nothing when the field has no error, so no empty element is left in the layout.
  if (!message) return null;
  // Block: the error paragraph; its id is the target of the field's aria-describedby.
  return (
    // Hidden from the accessibility tree; the input reads this text through aria-describedby instead.
    <p aria-hidden="true" className="form-error" id={id}>
      {message}
    </p>
  );
}

// Block: the whole upload page; it manages the media picker, camera capture, validation and saving.
export function UploadForm() {
  // Next.js router, used to send the user to the new viewpoint after a save.
  const router = useRouter();
  // Current sign-in state; the page renders nothing until it is known.
  const auth = useAuthSession();
  // Reference to the hidden file input, so the code can reset it after each pick.
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Counter that tags each media read; a read that finishes late is ignored if it is stale.
  const mediaRequest = useRef(0);
  // Holds the active MediaRecorder across renders so stop and cleanup can reach it.
  const recorderRef = useRef<MediaRecorder | null>(null);
  // Holds the camera stream so its tracks can be stopped when recording ends.
  const streamRef = useRef<MediaStream | null>(null);
  // Timer that stops the recording after the ten second limit.
  const recordingTimeoutRef = useRef<number | null>(null);
  // Recorded video pieces collected as they arrive, joined into one file when recording stops.
  const recordingChunksRef = useRef<Blob[]>([]);
  // Running byte total of the recording, checked against the 50 MB cap.
  const recordingSizeRef = useRef(0);
  // Set when the cap is hit, so the stop handler can show the size message.
  const recordingTooLargeRef = useRef(false);
  // Set on a recorder error so the stop handler does not treat partial data as a usable video.
  const recordingFailedRef = useRef(false);
  // Tracks whether the page is still mounted, so late async results are dropped.
  const mountedRef = useRef(false);
  // Either up to MAX_PHOTOS_PER_VIEWPOINT photos (first is the cover) or one video.
  // Selected photos or the single video, with preview URLs, shown in the gallery.
  const [media, setMedia] = useState<SelectedMedia[]>([]);
  // Index of the photo shown large in the preview.
  const [previewIndex, setPreviewIndex] = useState(0);
  // Video if the first item is a video; this drives the labels and the photo-only controls.
  const mediaKind = media[0]?.isVideo ? "video" : "photo";
  // Preview URLs currently in use, so the effect below can revoke the ones that were dropped.
  const mediaUrlsRef = useRef<string[]>([]);
  // True while the save is running; disables the controls to prevent double submits.
  const [submitting, setSubmitting] = useState(false);
  // True while files are being checked or read for EXIF; blocks submit until that finishes.
  const [readingMedia, setReadingMedia] = useState(false);
  // True while the browser is asking for camera permission.
  const [requestingCamera, setRequestingCamera] = useState(false);
  // True while the camera is recording.
  const [recording, setRecording] = useState(false);
  // Form-level error message shown above the submit button.
  const [error, setError] = useState("");
  // Existing viewpoint found by the server; shown in a notice instead of saving again.
  const [duplicate, setDuplicate] = useState<ExistingViewpoint | null>(null);
  // Per-field validation messages for the form.
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  // Latitude as typed or set; kept as text so partial input is not lost while typing.
  const [latitude, setLatitude] = useState("");
  // Longitude as typed or set, kept as text for the same reason as latitude.
  const [longitude, setLongitude] = useState("");
  // Handle to the map, used to move its view when the coordinates change.
  const mapRef = useRef<MapRef>(null);
  // Parsed pin from the coordinate text; ok is false while the text is incomplete or invalid.
  const pin = parseCoordinates(latitude, longitude);
  // True while the browser is looking up the device location.
  const [locating, setLocating] = useState(false);
  // Message shown when the location lookup or the browser's geolocation fails.
  const [locationError, setLocationError] = useState("");
  // Date and time the photo or video was taken, as a datetime-local string.
  const [capturedAt, setCapturedAt] = useState("");
  // Status line saying where the location came from or that the photo has no GPS.
  const [metadataNote, setMetadataNote] = useState("");
  // Whether the current field values came from the photo (not typed by the
  // user), so a later photo without EXIF can clear them without ever wiping
  // something the user entered themselves.
  const locationFromPhoto = useRef(false);
  // Same idea for the capture time: true when the time was read from the photo.
  const timeFromPhoto = useRef(false);
  // Block: rich text description as Tiptap JSON; starts as one empty paragraph.
  const [description, setDescription] = useState<JSONContent>({
    type: "doc",
    content: [{ type: "paragraph" }],
  });
  // Block: plain text of the description, recomputed only when the description changes.
  const descriptionText = useMemo(
    // Flatten the rich text JSON into plain words for the keyword matching below.
    () => richTextText(description),
    [description],
  );
  // Block: lighting and astronomy category suggestions based on words in the description.
  const suggestedCategories = useMemo(
    // Compute suggestions from the description text; recalculated only when the text changes.
    () => suggestLightingAstronomyCategories(descriptionText),
    [descriptionText],
  );
  // Category checkbox choices the user made; a missing key falls back to the suggestion.
  const [categoryOverrides, setCategoryOverrides] = useState<Partial<Record<CategoryValue, boolean>>>({});
  // Block: final list of checked categories: the user's choice, or the suggestion when not overridden.
  const selectedCategories = useMemo(() => categoryGroups.flatMap((group) =>
    group.categories
      // Keep a category if the user set it; otherwise use the suggestion, which applies to one group only.
      .filter(({ value }) => categoryOverrides[value] ?? (
        // Suggestions only apply to the lighting-astronomy group; other groups default to unchecked.
        group.value === "lighting-astronomy" && suggestedCategories.includes(value as never)
      ))
      // Return only the category values from the chosen entries.
      .map(({ value }) => value),
  ), [categoryOverrides, suggestedCategories]);

  // Block: sends signed-out visitors to login, then returns them to the upload page afterwards.
  useEffect(() => {
    if (auth.status === "signed-out") {
      // Replace the history entry so back does not return to this page before signing in.
      router.replace("/login?next=/upload");
    }
  }, [auth.status, router]);

  // Free preview URLs as files are removed or replaced, and on unmount.
  // Block: frees object URLs for media that was removed or replaced, so the memory is released.
  useEffect(() => {
    // Current preview URLs for the media selection.
    const urls = media.map(({ url }) => url);
    // Find URLs that were in the previous list but are no longer selected.
    mediaUrlsRef.current
      // Keep only the URLs that are no longer in the current selection.
      .filter((url) => !urls.includes(url))
      // Release each dropped preview URL with the browser.
      .forEach((url) => URL.revokeObjectURL(url));
    // Remember the current list so the next change can be compared against it.
    mediaUrlsRef.current = urls;
  }, [media]);

  // Block: releases all remaining preview URLs when the page unmounts.
  useEffect(() => {
    // Cleanup on unmount revokes every URL still held.
    return () => mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Block: marks the page as mounted and stops recording and the camera when it unmounts.
  useEffect(() => {
    // Mark the page as mounted so async callbacks know it is safe to update state.
    mountedRef.current = true;
    return () => {
      // Mark the page as unmounted so late callbacks stop touching state.
      mountedRef.current = false;
      // Invalidate any media read still in flight so its result is discarded.
      mediaRequest.current += 1;
      // Cancel the pending recording timer so it does not fire after the page is gone.
      if (recordingTimeoutRef.current !== null) {
        // Stop the 10-second recording timer.
        window.clearTimeout(recordingTimeoutRef.current);
      }
      // Grab the active recorder so it can be shut down.
      const recorder = recorderRef.current;
      // Only a recorder that exists needs cleanup.
      if (recorder) {
        // Detach the data handler first so stopping does not run it on a dead page.
        recorder.ondataavailable = null;
        // Detach the stop handler so unmounting does not change state.
        recorder.onstop = null;
        // Detach the error handler for the same reason.
        recorder.onerror = null;
        // Stop a recorder that is still active; an inactive one would throw if stopped again.
        if (recorder.state !== "inactive") recorder.stop();
      }
      // Release the camera so the camera light goes off and the device is freed.
      streamRef.current?.getTracks().forEach((track) => track.stop());
      // Forget the stream after stopping it.
      streamRef.current = null;
    };
  }, []);

  // Block: removes one field's error message once the user fixes that field.
  function clearFieldError(field: FormField) {
    // Returning the same object skips a re-render when there's nothing to clear.
    // Functional update reads the latest errors, so a quick edit never works from stale state.
    setFieldErrors((current) => {
      if (!current[field]) return current;
      // Copy the errors so the update is immutable.
      const next = { ...current };
      // Remove this field's message from the copy.
      delete next[field];
      return next;
    });
  }

  // Block: sets the field errors and moves focus to the first invalid field in form order.
  function showFieldErrors(form: HTMLFormElement, errors: FormFieldErrors) {
    // Show every error at once in the field list.
    setFieldErrors(errors);
    // Focus the first invalid field so keyboard and screen-reader users land on the problem.
    const first = FIELD_FOCUS_TARGETS.find(([field]) => errors[field]);
    // Focus that field's element so keyboard and screen reader users land on the problem.
    if (first) form.querySelector<HTMLElement>(first[1])?.focus();
  }

  // keepTyped: leave alone anything the user entered themselves.
  // Block: fills location and time from photo EXIF; keepTyped protects anything the user entered.
  function applyMetadata(metadata: PhotoMetadata, keepTyped = false) {
    // Pull out GPS latitude and longitude from the photo metadata.
    const { latitude: lat, longitude: lng } = metadata;
    // When keeping typed values, leave a typed location alone unless the current one came from a photo.
    if (keepTyped && !locationFromPhoto.current && (latitude || longitude)) {
      // Update the time only when it came from a photo or the time field is empty.
      if (timeFromPhoto.current || !capturedAt) {
        // Apply the photo's capture time, or clear the field if the photo has none.
        setCapturedAt(metadata.capturedAt ?? "");
        // Record whether the time now came from the photo.
        timeFromPhoto.current = Boolean(metadata.capturedAt);
      }
      // Typed location is kept, so there is nothing else to change.
      return;
    }
    // True when the photo carries both coordinates.
    const hasLocation = lat !== undefined && lng !== undefined;

    // Photo has GPS: place the pin and recenter the map on it.
    if (hasLocation) {
      // Set the coordinates, move the pin and recenter the map.
      placePin(lat, lng, true);
      // Mark the coordinates as photo-derived so a later photo without GPS can clear them.
      locationFromPhoto.current = true;
    // Photo has no GPS but the previous photo did; the old coordinates are cleared below.
    } else if (locationFromPhoto.current) {
      // The previous photo filled these in; this one has nothing to offer.
      setLatitude("");
      setLongitude("");
      // Coordinates are no longer photo-derived after this change.
      locationFromPhoto.current = false;
    }

    // Keep a typed time when it was not from a photo.
    if (keepTyped && !timeFromPhoto.current && capturedAt) {
      // Keep the typed date.
    // Photo has a capture time and the user's time is not protected, so use the photo's time.
    } else if (metadata.capturedAt) {
      // Fill the capture time from the photo.
      setCapturedAt(metadata.capturedAt);
      // Mark the time as photo-derived.
      timeFromPhoto.current = true;
    // Photo has no time but the previous one did; clear the old time.
    } else if (timeFromPhoto.current) {
      // Clear the time that came from the previous photo.
      setCapturedAt("");
      // The time is no longer photo-derived.
      timeFromPhoto.current = false;
    }

    // Tell the user whether the location came from GPS or still needs a manual pin.
    setMetadataNote(
      // Choose the note based on whether this photo had GPS data.
      hasLocation
        // GPS was found: say so, and let the user correct it if it is wrong.
        ? "Location filled in from the photo's GPS data. Adjust it if it isn't right."
        // No GPS: ask the user to place the pin on the map themselves.
        : "No GPS data found in photo; please place a pin on the map",
    );
  }

  // Block: sets the coordinates from a map click, a drag, GPS or a photo, and clears their errors.
  function placePin(lat: number, lng: number, recenter = false) {
    // Coordinates are now chosen by the user or map, not read from the photo.
    locationFromPhoto.current = false;
    // Clear the EXIF note, since the location was set by hand or on the map.
    setMetadataNote("");
    // The new pin is valid, so the latitude error goes away.
    clearFieldError("latitude");
    // The new pin is valid, so the longitude error goes away.
    clearFieldError("longitude");
    // Store latitude with five decimals (about a metre) as text for the input.
    setLatitude(lat.toFixed(5));
    // Store longitude with the same precision.
    setLongitude(lng.toFixed(5));
    // Move the map to the pin when asked, for example after a photo or GPS fix.
    if (recenter) mapRef.current?.jumpTo({ center: [lng, lat] });
  }

  // Block: handles typing in the latitude or longitude box and validates the new pair.
  function changeCoordinate(field: "latitude" | "longitude", value: string) {
    // Build the pair as it will be after this keystroke, so both values are validated together.
    const next = { latitude, longitude, [field]: value };
    // Typing takes ownership of the location, so it is no longer treated as photo-derived.
    locationFromPhoto.current = false;
    // Drop the EXIF note, since the user changed the coordinates.
    setMetadataNote("");
    // Update the box that changed; the ternary picks the latitude or longitude setter.
    (field === "latitude" ? setLatitude : setLongitude)(value);
    // Validate the new pair with the shared rules.
    const check = validateViewpointInput(next);
    // Show an error for this field only once a value is typed and it is invalid.
    const message = value && !check.ok ? check.fieldErrors[field] : undefined;
    // Set or clear only this field's error, leaving the other field's message alone.
    setFieldErrors((current) => ({ ...current, [field]: message }));
    // Parse the text as numbers to see whether it forms a valid pin.
    const parsed = parseCoordinates(next.latitude, next.longitude);
    // Only move the map when both values parse.
    if (parsed.ok) {
      // Center the map on the typed coordinates; the map takes [longitude, latitude].
      mapRef.current?.jumpTo({ center: [parsed.value.longitude, parsed.value.latitude] });
    }
  }

  // Clear the last location message before trying again.
  function centerOnMyLocation() {
    // This browser has no location API, so explain the options and let the user place the pin.
    setLocationError("");
    if (!navigator.geolocation) {
      // Tell the user the fallback options when location sharing is not available.
      setLocationError("This browser can't share your location. Place a pin or enter coordinates.");
      return;
    }
    // Show the locating state while the browser looks for the position.
    setLocating(true);
    // Ask for the current position; the success and failure callbacks follow.
    navigator.geolocation.getCurrentPosition(
      // Callback when the browser returns coordinates.
      ({ coords }) => {
        // Stop the locating state.
        setLocating(false);
        // Place the pin at the device location and recenter the map.
        placePin(coords.latitude, coords.longitude, true);
      },
      // Callback for a failed lookup, such as permission denied or a timeout.
      (failure) => {
        // Stop the locating state after a failure as well.
        setLocating(false);
        // Map the error code to a clear message for the user.
        setLocationError(geolocationErrorMessage(failure.code));
      },
      // Give up after 10 seconds, and accept a cached location up to one minute old.
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  // Block: clears location and time that came from a previous photo, and notes that videos have no GPS.
  function clearPhotoDerivedMetadata() {
    // Only clear coordinates that came from a photo; never wipe ones the user typed.
    if (locationFromPhoto.current) {
      // Empty the latitude the photo supplied.
      setLatitude("");
      // Empty the longitude the photo supplied.
      setLongitude("");
      // The coordinates are no longer photo-derived.
      locationFromPhoto.current = false;
    }
    // Same rule for the capture time: clear it only when a photo supplied it.
    if (timeFromPhoto.current) {
      // Empty the time the photo supplied.
      setCapturedAt("");
      timeFromPhoto.current = false;
    }
    // Videos carry no GPS in this app, so tell the user to place the pin or enter the location.
    setMetadataNote("Location isn't read from videos. Place a pin on the map or enter the location below.");
  }

  // Photos are added to the selection; a video replaces it.
  // Block: validates newly chosen files, then adds photos to the selection or replaces it with a video.
  async function handleMediaFiles(files: File[]) {
    // Nothing was chosen, so leave the current selection alone.
    if (!files.length) return;
    // Give this read a new id so an older, slower read cannot overwrite newer results.
    const requestId = ++mediaRequest.current;
    // Clear the old form error before checking the new files.
    setError("");
    // Clear the previous media error for the new selection.
    clearFieldError("media");
    // Block the submit and pickers while the files are checked.
    setReadingMedia(true);

    // Files that passed the check as photos.
    const photos: File[] = [];
    // Files that passed the check as videos.
    const videos: File[] = [];
    // Messages for rejected files; shown together under the media field.
    const problems: string[] = [];
    // Wrap the whole check so an unexpected failure still shows a media error.
    try {
      // Check each file on its own so one bad file does not stop the others.
      for (const file of files) {
        // Per-file validation; a failure is recorded and the loop moves on to the next file.
        try {
          // Read only the first 16 bytes, which is enough to check the file signature cheaply.
          const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
          // Check the file signature, declared type and size; throws with a reason if the file is invalid.
          const type = validateMedia(header, file.type, file.size);
          // Sort the valid file into the photo or video list by its detected MIME type.
          (type.startsWith("video/") ? videos : photos).push(file);
        // Any validation failure lands here and becomes a message for this file.
        } catch (validationError) {
          const message =
            validationError instanceof Error
              ? validationError.message
              : "Choose a valid photo or video.";
          // With several files, prefix the message with the file name so the user knows which one failed.
          problems.push(files.length > 1 ? `${file.name}: ${message}` : message);
        }
      }
      // A newer selection started while this one was being read; drop these results.
      if (requestId !== mediaRequest.current) return;

      // A video cannot be mixed with other files; the user must choose one video or only photos.
      if (videos.length && files.length > 1) {
        // Explain the rule: a video goes alone, or only photos can be added.
        problems.push("A video must be uploaded on its own. Choose one video, or only photos.");
      // A single video replaces the current selection.
      } else if (videos.length) {
        // A video has no usable GPS here, so drop the location and time from the previous photo.
        clearPhotoDerivedMetadata();
        // Replace the selection with the one video and create a preview URL for it.
        setMedia([{ file: videos[0], url: URL.createObjectURL(videos[0]), isVideo: true }]);
        // Show the video first.
        setPreviewIndex(0);
      // Photos are added to the current selection, up to the limit.
      } else if (photos.length) {
        // A selected video is replaced by photos, so start from an empty list in that case.
        const current = mediaKind === "video" ? [] : media;
        // Number of photo slots still free under the limit.
        const room = MAX_PHOTOS_PER_VIEWPOINT - current.length;
        // More photos than free slots: tell the user about the limit.
        if (photos.length > room) {
          // Explain the 10-photo cap.
          problems.push(`A viewpoint can have up to ${MAX_PHOTOS_PER_VIEWPOINT} photos.`);
        }
        // Keep only as many new photos as there is room for.
        const added = photos.slice(0, room);
        // Location and time come from the cover, so only a new cover sets them.
        const metadata =
          !current.length && added.length
            // Read GPS and capture time from the cover photo's bytes.
            ? await extractPhotoMetadata(await added[0].arrayBuffer())
            // No metadata is needed when the new photos do not become the cover.
            : null;
        // A newer selection started while the EXIF read ran; drop this result.
        if (requestId !== mediaRequest.current) return;
        // Only update the selection when at least one photo was added.
        if (added.length) {
          // Append the new photos after the existing ones and create preview URLs for them.
          setMedia([
            ...current,
            ...added.map((file) => ({ file, url: URL.createObjectURL(file), isVideo: false })),
          ]);
          // Show the first newly added photo.
          setPreviewIndex(current.length);
          // Apply GPS and time from the cover photo to the form.
          if (metadata) applyMetadata(metadata);
        }
      }

      // Report any rejected files under the media field.
      if (problems.length) {
        // Join all messages into one media error, keeping the other field errors.
        setFieldErrors((errors) => ({ ...errors, media: problems.join(" ") }));
      }
    // Unexpected failure: show a generic media error.
    } catch {
      // A newer selection started; ignore this failure.
      if (requestId !== mediaRequest.current) return;
      setFieldErrors((errors) => ({ ...errors, media: "Choose a valid photo or video." }));
    } finally {
      // Clear the reading state only if this is still the latest request.
      if (requestId === mediaRequest.current) setReadingMedia(false);
    }
  }

  // Block: removes one photo from the selection and re-reads location and time if the cover changed.
  async function removePhoto(index: number) {
    // Photos left after removing the one at this index.
    const remaining = media.filter((_, position) => position !== index);
    // Update the selection without the removed photo.
    setMedia(remaining);
    // Keep the preview on a valid index after the removal.
    setPreviewIndex(Math.max(0, Math.min(index, remaining.length - 1)));
    // Removing a photo clears any stale media error.
    clearFieldError("media");
    // No photos left: clear the note and stop.
    if (!remaining.length) {
      // The note described photos that no longer exist.
      setMetadataNote("");
      return;
    }
    // The removed photo was the cover, so the new first photo must be read for location and time.
    if (index === 0) {
      // New id so a slow read of an older cover cannot overwrite this one.
      const requestId = ++mediaRequest.current;
      // Block submit while the new cover's metadata is read.
      setReadingMedia(true);
      try {
        // Read EXIF from the new cover photo.
        const metadata = await extractPhotoMetadata(await remaining[0].file.arrayBuffer());
        // Apply the new cover's data without overwriting values the user typed.
        if (requestId === mediaRequest.current) applyMetadata(metadata, true);
      // Clear the reading state only if this is still the latest request.
      } finally {
        // Done reading the new cover.
        if (requestId === mediaRequest.current) setReadingMedia(false);
      }
    }
  }

  // Block: file input change handler; takes the chosen files and passes them on.
  function handleMediaChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    // Copy the FileList into an array so it survives the input being reset below.
    const files = Array.from(input.files ?? []);
    // Reset so the same file can be picked again after removing it.
    input.value = "";
    // Start the check without waiting; the state updates when the check finishes.
    void handleMediaFiles(files);
  }

  // Block: stops every track on the camera stream and forgets the stream.
  function stopCameraStream() {
    // Turn off the camera tracks so the camera light goes off.
    streamRef.current?.getTracks().forEach((track) => track.stop());
    // Drop the reference to the stopped stream.
    streamRef.current = null;
  }

  // Block: stops an active recording; the recorder's stop event then saves the result.
  function stopRecording() {
    const recorder = recorderRef.current;
    // Only stop a recorder that is still recording.
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  // Block: asks for camera access and records up to ten seconds of silent video.
  async function startRecording() {
    // Clear any previous recording error before starting.
    setError("");
    // The browser has no camera API, so show a message and stop.
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera recording is not available in this browser.");
      return;
    }

    // The browser has no MediaRecorder, so video recording is not supported.
    if (typeof MediaRecorder === "undefined") {
      setError("Video recording is not supported in this browser.");
      return;
    }

    // Show the requesting state while the browser's camera permission prompt is open.
    setRequestingCamera(true);
    try {
      // Ask for the back camera when available, with no audio track.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      // The page was left while the prompt was open; release the camera just granted.
      if (!mountedRef.current) {
        // Stop the new camera tracks, since nothing will use them.
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      // Keep the stream so it can be stopped later.
      streamRef.current = stream;
      // Pick the first MIME type from the list that this browser can actually record.
      const mimeType = RECORDING_MIME_TYPES.find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      // Create the recorder with the chosen type; undefined lets the browser pick its default.
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      // Store the recorder so the stop and cleanup code can reach it.
      recorderRef.current = recorder;
      // Reset the collected pieces for this new recording.
      recordingChunksRef.current = [];
      // Reset the running size.
      recordingSizeRef.current = 0;
      // Reset the size-limit flag.
      recordingTooLargeRef.current = false;
      // Reset the failure flag.
      recordingFailedRef.current = false;
      // Block: receives each recorded piece and stops the recording if the 50 MB cap would be exceeded.
      recorder.ondataavailable = (event) => {
        // Skip empty pieces.
        if (!event.data.size) return;
        // Total size if this piece is added.
        const nextSize = recordingSizeRef.current + event.data.size;
        // Adding this piece would go past the cap.
        if (nextSize > MAX_VIDEO_BYTES) {
          // Remember the cap was hit so the stop handler can report it.
          recordingTooLargeRef.current = true;
          // Stop now so no more data arrives past the limit.
          stopRecording();
          // Discard the piece that went over the cap.
          return;
        }
        // Keep the piece that fits.
        recordingChunksRef.current.push(event.data);
        // Update the running total.
        recordingSizeRef.current = nextSize;
      };
      // Block: recorder error; flags the failure and shows a message.
      recorder.onerror = () => {
        // Stop the stop handler from treating partial data as a usable recording.
        recordingFailedRef.current = true;
        // Tell the user the recording was interrupted.
        setError("The video recording was interrupted. Try again.");
      };
      // Block: runs when recording ends; releases the camera, then turns the pieces into a file.
      recorder.onstop = () => {
        // Cancel the auto-stop timer if the user stopped early.
        if (recordingTimeoutRef.current !== null) {
          // Stop the pending auto-stop timer.
          window.clearTimeout(recordingTimeoutRef.current);
          // Clear the stored timer id.
          recordingTimeoutRef.current = null;
        // No active recorder remains.
        }
        // Release the camera now that recording is done.
        recorderRef.current = null;
        // Return the record button to its idle state.
        stopCameraStream();
        setRecording(false);

        // The recording failed earlier, and its error is already shown.
        if (recordingFailedRef.current) return;
        // The recording hit the cap: explain it and ask for a shorter video.
        if (recordingTooLargeRef.current) {
          setError("The recording exceeded the 50 MB limit. Try a shorter video.");
          return;
        }
        // Collected pieces of the recording.
        const chunks = recordingChunksRef.current;
        // Nothing was recorded.
        if (!chunks.length) {
          // Tell the user to try again.
          setError("No video data was recorded. Try again.");
          return;
        }
        // Work out the type from the recorder, or from the first piece if the recorder did not report one.
        const recordedType = normalizeMediaMimeType(
          recorder.mimeType || chunks[0].type,
        );
        // Only MP4 and WebM are accepted for upload; any other type is refused.
        if (recordedType !== "video/mp4" && recordedType !== "video/webm") {
          // Explain that this browser cannot produce a supported format.
          setError("This browser could not create a supported MP4 or WebM video.");
          return;
        }
        // Pick the file extension that matches the type.
        const extension = recordedType === "video/mp4" ? "mp4" : "webm";
        // Join the pieces into one File with a timestamped name.
        const recordedFile = new File(
          chunks,
          // Timestamp keeps the names unique across repeated recordings.
          `viewfinder-recording-${Date.now()}.${extension}`,
          { type: recordedType },
        );
        // Run the finished recording through the same checks as a chosen file.
        void handleMediaFiles([recordedFile]);
      };

      // Deliver data every 250 ms so pieces are collected while recording continues.
      recorder.start(250);
      // Show the recording state on the button.
      setRecording(true);
      // Block: stops the recording after ten seconds.
      recordingTimeoutRef.current = window.setTimeout(() => {
        // Only stop if it is still recording.
        if (recorder.state === "recording") recorder.stop();
      }, MAX_RECORDING_DURATION_MS);
    // Block: the camera could not start; release the stream and show why.
    } catch (cameraError) {
      // Release any camera that was opened before the failure.
      stopCameraStream();
      // The page is gone, so skip the error message.
      if (!mountedRef.current) return;
      // The user denied camera permission: say so and explain how to fix it.
      if (cameraError instanceof DOMException && cameraError.name === "NotAllowedError") {
        setError("Camera access was denied. Allow camera access to record a video.");
      // No camera on the device: suggest choosing an existing video file.
      } else if (cameraError instanceof DOMException && cameraError.name === "NotFoundError") {
        setError("No camera was found. Choose an existing video file instead.");
      // Any other camera error gets a generic message.
      } else {
        setError("Couldn't start video recording. Check camera access and try again.");
      }
    // Block: clear the requesting state if the page is still mounted.
    } finally {
      // The permission prompt has finished.
      if (mountedRef.current) setRequestingCamera(false);
    }
  }

  // Block: validates on the client, checks the server, uploads media, then saves the viewpoint.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Stop the browser's normal form post; the save is done by fetch instead.
    event.preventDefault();
    // Keep the form element so invalid fields can be focused.
    const form = event.currentTarget;
    // Clear the previous submit error.
    setError("");
    // Clear any earlier duplicate notice.
    setDuplicate(null);

    // Collect the form values; the title and area are read from the native inputs by name.
    const input = {
      // Title from the input named title.
      title: String(new FormData(form).get("title") ?? ""),
      // Area from the input named area.
      area: String(new FormData(form).get("area") ?? ""),
      // Description is the rich text JSON from editor state.
      description,
      // Coordinates come from state, since the map can change them too.
      latitude,
      longitude,
    };
    // Run the shared validation rules first for quick feedback.
    const clientCheck = validateViewpointInput(input);
    // Copy the client field errors, or use none when the input is valid.
    const clientErrors: FormFieldErrors = clientCheck.ok ? {} : { ...clientCheck.fieldErrors };
    // A photo or video is required, so add a media error when none is chosen.
    if (!media.length) clientErrors.media = "Add a photo or video to continue.";
    // Stop here when anything is invalid, showing the errors and focusing the first one.
    if (!clientCheck.ok || !media.length) {
      // Show the errors and focus the first field with a problem.
      showFieldErrors(form, clientErrors);
      return;
    }
    // Clear all errors before the server check.
    setFieldErrors({});

    // Block the controls while saving.
    setSubmitting(true);
    // Everything from here can fail, so the catch turns any error into a friendly message.
    try {
      // Server check runs before the media upload so a rejected viewpoint
      // never leaves an orphaned file in storage.
      const serverCheck = await checkViewpointOnServer(input);
      // The server rejected the input or found a duplicate; nothing has been uploaded yet.
      if (!serverCheck.ok) {
        // Show the existing viewpoint instead of creating a second one.
        if ("duplicate" in serverCheck) {
          // Show the duplicate notice.
          setDuplicate(serverCheck.duplicate);
          // Stop here; nothing was uploaded or saved.
          return;
        }
        // Show the server's field errors on their fields.
        showFieldErrors(form, serverCheck.fieldErrors);
        // Stop after showing the field errors.
        return;
      }
      // Save what the server approved, not the client's own copy.
      const { title, area, description: descriptionJson } = serverCheck.value;
      // Coordinates are taken from the server-approved value too.
      const { latitude, longitude } = serverCheck.value;

      // Upload the media after the server accepted the viewpoint, so a rejected one leaves no files behind.
      const paths = await uploadAll(media.map(({ file }) => file));

      // POST the viewpoint and its media paths to the save route.
      const saveResponse = await fetch("/api/viewpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Send the approved fields, the cover path and the extra photo paths together.
        body: JSON.stringify({
          title,
          area,
          description: descriptionJson,
          latitude,
          longitude,
          // The first upload is the cover photo.
          mediaPath: paths[0],
          // Keep the original file name of the cover.
          photoName: media[0].file.name,
          // Pair each remaining path with its original file name, in order.
          extraPhotos: paths.slice(1).map((mediaPath, index) => ({
            mediaPath,
            photoName: media[index + 1].file.name,
          })),
          // Date and time of the photo or recording; empty when unknown.
          capturedAt,
          // Selected category values.
          categories: selectedCategories,
        }),
      });
      // Parse the save reply, which may hold a viewpoint, an error or a duplicate.
      const saved = (await saveResponse.json()) as {
        viewpoint?: { id: string };
        error?: string;
        duplicate?: ExistingViewpoint;
      };
      // The server found a duplicate at save time: show it and stop.
      if (saved.duplicate) {
        // Show the duplicate notice.
        setDuplicate(saved.duplicate);
        return;
      }
      // Save failed or returned no id: show the server's error.
      if (!saveResponse.ok || !saved.viewpoint?.id) {
        // Raise the error so the catch shows it.
        throw new Error(saved.error ?? "The viewpoint could not be saved.");
      }
      // Go to the new viewpoint's page.
      router.push(`/viewpoints/${saved.viewpoint.id}`);
    // Block: turns any upload or save error into a message the user can act on.
    } catch (submitError) {
      // Show the friendly error text.
      setError(getFriendlyUploadError(submitError));
    // Block: re-enable the form after the attempt, whether it worked or failed.
    } finally {
      // Re-enable the controls.
      setSubmitting(false);
    }
  }

  // Render nothing while the session is loading or the user is being sent to login.
  if (auth.status === "loading" || auth.status === "signed-out") return null;
  // Block: shows the session error with an alert when the session check failed.
  if (auth.status === "error") {
    // Error view for a failed session check.
    return (
      <main className="upload-shell">
        {/* Announced immediately because of the alert role, so the user knows sign-in failed. */}
        <p className="form-error" role="alert">{auth.error}</p>
      </main>
    );
  }

  // Block: the main upload page: header, heading, then the form with its fields in order.
  return (
    <main className="upload-shell">
      {/* Block: top bar with the ViewFinder home link and a link back to the map. */}
      <header className="upload-header">
        {/* Home link with the brand mark; the aria-label gives it a clear name. */}
        <Link className="wordmark" href="/" aria-label="ViewFinder map">
          <span className="brand-mark" aria-hidden="true">
            <MapPin size={14} strokeWidth={1.7} />
          </span>
          <span>viewfinder</span>
        </Link>
        {/* Link back to the map view. */}
        <Link className="upload-back" href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Back to map
        </Link>
      </header>

      {/* Block: page content: heading and form. */}
      <div className="upload-layout">
        {/* Block: the page heading and short introduction. */}
        <div className="upload-heading">
          <p className="eyebrow">Share a good find</p>
          <h1>Add your viewpoint</h1>
          <p>A photo or video, a little context, and the place that made you stop.</p>
        </div>

        {/* Block: the form; submitting it goes through handleSubmit. */}
        <form className="upload-form" onSubmit={handleSubmit}>
          {/* Block: required title field with a length limit and an inline error. */}
          <label className="field">
            <span>Title</span>
            {/* Title input: required and capped at the title length limit. */}
            <Input
              name="title"
              placeholder="Name this view"
              required
              maxLength={TITLE_MAX_LENGTH}
              // Mark the title invalid for assistive technology only when there is an error.
              aria-invalid={fieldErrors.title ? true : undefined}
              // Point the input at its error text when one is shown.
              aria-describedby={fieldErrors.title ? "title-error" : undefined}
              // Typing in the title clears its error.
              onChange={() => clearFieldError("title")}
            />
            {/* Inline error for the title. */}
            <FieldError id="title-error" message={fieldErrors.title} />
          </label>

          {/* Block: description field wrapper; the rich text editor sits inside it. */}
          <div className="field">
            <span>Description</span>
            {/* Block: the rich text editor; it stores the JSON and clears the description error on change. */}
            <RichTextEditor
              value={description}
              // Editor change: clear the error and store the new document.
              onChange={(value) => {
                // Typing in the description clears its error.
                clearFieldError("description");
                // Keep the latest rich text for submit and for the suggestions.
                setDescription(value);
              }}
            />
            {/* Inline error for the description. */}
            <FieldError id="description-error" message={fieldErrors.description} />
          </div>

          {/* Block: category checkboxes, one fieldset per group. */}
          <div className="category-groups" aria-label="Viewpoint categories">
            {/* Render each group as its own fieldset. */}
            {categoryGroups.map((group) => (
              // Group fieldset; its key is the group value.
              <fieldset className="lighting-astronomy-fields" key={group.value}>
                {/* The legend is the group's visible title. */}
                <legend>{group.label}</legend>
                {/* Only the lighting-astronomy group gets the suggestion note. */}
                {group.value === "lighting-astronomy" && (
                  // Explains that suggestions come from the description and can be changed before publishing.
                  <p>Suggestions are based on your description. You can change them before publishing.</p>
                )}
                <div className="lighting-astronomy-options">
                  {/* Render each category as one checkbox. */}
                  {group.categories.map((category) => {
                    // Checked state: the user's choice if they made one, otherwise the suggestion.
                    const checked = categoryOverrides[category.value] ?? (
                      // Suggestions only apply to the lighting-astronomy group.
                      group.value === "lighting-astronomy" &&
                      suggestedCategories.includes(category.value as never)
                    );
                    // Whether this category is currently suggested from the description.
                    const suggested = group.value === "lighting-astronomy" &&
                      suggestedCategories.includes(category.value as never);
                    return (
                      <label key={category.value}>
                        <input
                          // Controlled checkbox: the checked state comes from the computed value above.
                          checked={checked}
                          // Toggle this category and store the result as the user's override.
                          onChange={() => setCategoryOverrides((current) => ({
                            ...current,
                            // Store the opposite of what is shown as the user's choice.
                            [category.value]: !checked,
                          }))}
                          type="checkbox"
                        />
                        <span>{category.label}</span>
                        {/* Label suggested categories so the user knows why they are checked. */}
                        {suggested && <small>Suggested</small>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          {/* Block: photo and video picker, the preview and the record controls. */}
          <div className="photo-field">
            <span>Photos or video</span>
            {/* Block: the file input for photos or one video; the visible drop area clicks through to it. */}
            <input
              // Connect the input to the ref so the code can reset it.
              ref={fileInputRef}
              // Limit the file picker to the accepted media types.
              accept={MEDIA_ACCEPT}
              // Name the input for screen readers, since its visible label is elsewhere.
              aria-label="Choose photos or a video"
              // Mark the input invalid when a media error exists.
              aria-invalid={fieldErrors.media ? true : undefined}
              // Point the input at the media error when one is shown.
              aria-describedby={fieldErrors.media ? "media-error" : undefined}
              className="photo-input"
              // Disable the picker while saving, reading files or recording.
              disabled={submitting || readingMedia || requestingCamera || recording}
              id="viewpoint-media"
              // Allow choosing several photos at once.
              multiple
              name="media"
              // Pass the chosen files to the media handler.
              onChange={handleMediaChange}
              type="file"
            />
            {/* Show the gallery when there is media; otherwise show the drop area. */}
            {media.length ? (
              // Block: preview of the selected media with the change and remove controls.
              <div className="grid gap-2">
                {/* Show the selected items, with the one in view at the current index. */}
                <MediaGallery
                  index={previewIndex}
                  // Build the gallery items from the current selection.
                  items={media.map(({ url, isVideo }, index) => ({
                    src: url,
                    isVideo,
                    // Describe each preview for screen readers, with its position among the photos.
                    alt: isVideo
                      ? "Selected video preview"
                      : `Selected photo ${index + 1} of ${media.length}`,
                  }))}
                  label="Selected media"
                  onIndexChange={setPreviewIndex}
                />
                {/* Block: change-media and remove-photo controls. */}
                <div className="flex flex-wrap items-center gap-4">
                  {/* Clicking this label opens the file picker; the wording depends on whether the media is a video. */}
                  <label className="media-change" htmlFor="viewpoint-media">
                    {mediaKind === "video" ? "Change media" : "Add more photos"}
                  </label>
                  {/* Removal is only offered for photos; a video is replaced rather than removed. */}
                  {mediaKind === "photo" && (
                    // Block: removes the photo currently in view.
                    <button
                      className="media-change"
                      // Block removal while the form is busy.
                      disabled={submitting || readingMedia}
                      // Remove the photo that is in preview.
                      onClick={() => void removePhoto(previewIndex)}
                      type="button"
                    >
                      Remove this photo
                    </button>
                  )}
                </div>
                {/* Block: shows how many photos are selected out of the limit. */}
                {mediaKind === "photo" && (
                  // Explains the count limit and that the first photo is the cover.
                  <p className="upload-hint">
                    {media.length} of {MAX_PHOTOS_PER_VIEWPOINT} photos. The first one is the cover.
                  </p>
                )}
              </div>
            ) : (
              // Block: drop area shown when nothing is selected; clicking it opens the picker.
              <label className="photo-drop" htmlFor="viewpoint-media">
                <ImagePlus size={26} aria-hidden="true" />
                {/* Show a checking message while the file is being read. */}
                <strong>{readingMedia ? "Checking media…" : "Choose photos or a video"}</strong>
                <span>
                  {/* Explain what is happening while the file is checked. */}
                  {readingMedia
                    ? "Checking the file"
                    // Tell the user the accepted formats and size limits.
                    : "Up to 10 photos (PNG, JPG, WEBP, 10 MB each) or one video (MP4, WebM, 50 MB)"}
                </span>
              </label>
            )}
            {/* Block: the in-app video recorder button and its notes. */}
            <div className="record-controls">
              {/* Block: starts or stops the in-app camera recording. */}
              <button
                // Tell assistive technology whether recording is active.
                aria-pressed={recording}
                className="record-button"
                // Block starting a recording while another action is busy.
                disabled={submitting || readingMedia || requestingCamera}
                // Stop if recording, otherwise start a new recording.
                onClick={recording ? stopRecording : startRecording}
                type="button"
              >
                {/* Show a stop icon while recording and a video icon otherwise. */}
                {recording ? (
                  <Square size={15} aria-hidden="true" />
                ) : (
                  <Video size={16} aria-hidden="true" />
                )}
                <span>
                  {/* Show the camera request, recording or idle state in the label. */}
                  {requestingCamera
                    ? "Requesting camera…"
                    : recording
                      ? "Stop recording"
                      : "Record a video"}
                </span>
              </button>
              {/* Explain that in-app videos are silent and end automatically after ten seconds. */}
              <p className="upload-hint">
                In-app videos are silent and stop automatically after 10 seconds.
                Videos keep their location data.
              </p>
            </div>
            {/* Not inside a <label>, and media errors appear after an async
                file read without moving focus, so this one announces itself. */}
            {/* Block: media error message, announced as soon as it appears. */}
            {fieldErrors.media && (
              // Role alert so the error is read out when it appears after the async file check.
              <p className="form-error" id="media-error" role="alert">{fieldErrors.media}</p>
            )}
          </div>

          {/* Block: location section with the map, the coordinate fields and the photo note. */}
          <fieldset className="location-fields">
            {/* Location heading with a pin icon. */}
            <legend><MapPin size={15} aria-hidden="true" /> Location</legend>
            {/* Block: the map used to choose the viewpoint location. */}
            <div className="location-picker">
              {/* Map starts centered on the pin, or on a default place when there is no valid pin. */}
              <BaseMap
                // Use the typed pin when valid, otherwise a default center point.
                center={pin.ok ? pin.value : { latitude: 38.9717, longitude: -95.2353 }}
                // Zoom level suited to picking a location.
                zoom={12}
                // Top-down view with no tilt or rotation, so clicks map cleanly to positions.
                pitch={0}
                bearing={0}
                // Give the page a handle to move the map.
                mapRef={mapRef}
                // Describe the map for screen readers, including how to place the pin.
                label="Map for choosing the viewpoint location. Click or tap to place the pin."
                // Clicking the map places the pin there.
                onClick={(event) => placePin(event.lngLat.lat, event.lngLat.lng)}
              >
                {/* Show the marker only when the coordinates parse. */}
                {pin.ok && (
                  // Block: draggable pin marker at the parsed coordinates.
                  <Marker
                    // Anchor the pin at its tip so the point sits exactly on the location.
                    anchor="bottom"
                    // Let the user drag the pin to fine-tune the position.
                    draggable
                    latitude={pin.value.latitude}
                    // Put the marker at the parsed coordinates.
                    longitude={pin.value.longitude}
                    // Dragging the pin updates the coordinates.
                    onDrag={(event) => placePin(event.lngLat.lat, event.lngLat.lng)}
                  >
                    {/* Accessible marker named Selected location. */}
                    <span aria-label="Selected location" className="map-marker" role="img">
                      <MapPin aria-hidden="true" size={18} />
                    </span>
                  </Marker>
                )}
              </BaseMap>
            </div>
            <div className="record-controls location-picker-controls">
              {/* Block: button that centers the pin on the device's current location. */}
              <button
                className="record-button"
                // Block the lookup while one is already running.
                disabled={locating}
                // Start the location lookup.
                onClick={centerOnMyLocation}
                type="button"
              >
                <MapPin size={16} aria-hidden="true" />
                <span>{locating ? "Finding your location…" : "Center on my current location"}</span>
              </button>
              {/* Show any location lookup failure below the button. */}
              {locationError && <p className="form-error" role="alert">{locationError}</p>}
            </div>
            {/* Block: latitude field, required and validated as a decimal number. */}
            <label className="field">
              <span>Latitude</span>
              {/* Latitude input: typed text, required, decimal, with any step size. */}
              <Input
                name="latitude"
                // Show a numeric keypad with a decimal point on phones.
                inputMode="decimal"
                placeholder="38.9717"
                // Latitude is required to submit.
                required
                // Allow any decimal value, not just whole steps.
                step="any"
                type="number"
                // Show the stored latitude text.
                value={latitude}
                // Mark invalid latitude for assistive technology.
                aria-invalid={fieldErrors.latitude ? true : undefined}
                // Point to the latitude error when one is shown.
                aria-describedby={fieldErrors.latitude ? "latitude-error" : undefined}
                // Typing in latitude updates it and validates the pair.
                onChange={(event) => changeCoordinate("latitude", event.target.value)}
              />
              {/* Inline error for the latitude. */}
              <FieldError id="latitude-error" message={fieldErrors.latitude} />
            </label>
            {/* Block: longitude field, with the same rules as latitude. */}
            <label className="field">
              <span>Longitude</span>
              {/* Longitude input, required and numeric. */}
              <Input
                name="longitude"
                inputMode="decimal"
                placeholder="-95.2353"
                // Longitude is required to submit.
                required
                step="any"
                type="number"
                // Show the stored longitude text.
                value={longitude}
                // Mark invalid longitude for assistive technology.
                aria-invalid={fieldErrors.longitude ? true : undefined}
                // Point to the longitude error when one is shown.
                aria-describedby={fieldErrors.longitude ? "longitude-error" : undefined}
                // Typing in longitude updates it and validates the pair.
                onChange={(event) => changeCoordinate("longitude", event.target.value)}
              />
              {/* Inline error for the longitude. */}
              <FieldError id="longitude-error" message={fieldErrors.longitude} />
            </label>
            {/* Block: note about where the location came from, read out as a status message. */}
            {metadataNote && (
              <p className="upload-hint" role="status">{metadataNote}</p>
            )}
          </fieldset>

          {/* Block: optional neighborhood or city field. */}
          <label className="field">
            <span>Neighborhood or city (optional)</span>
            {/* Optional area; capped at the area length limit. */}
            <Input
              name="area"
              placeholder="Lawrence, KS"
              // Cap the area length to match the server rule.
              maxLength={AREA_MAX_LENGTH}
              // Mark invalid area for assistive technology.
              aria-invalid={fieldErrors.area ? true : undefined}
              // Point to the area error when one is shown.
              aria-describedby={fieldErrors.area ? "area-error" : undefined}
              // Typing in the area clears its error.
              onChange={() => clearFieldError("area")}
            />
            {/* Inline error for the area. */}
            <FieldError id="area-error" message={fieldErrors.area} />
          </label>

          {/* Block: optional date and time field for when the media was taken or recorded. */}
          <label className="field">
            {/* Label says recorded for a video and taken for a photo. */}
            <span>Date and time {mediaKind === "video" ? "recorded" : "taken"} (optional)</span>
            {/* Date and time input, with a local datetime format. */}
            <Input
              name="capturedAt"
              type="datetime-local"
              // Show the stored date and time.
              value={capturedAt}
              // A typed date is the user's own choice, so the photo flag is cleared.
              onChange={(event) => {
                // The user typed the time, so it is no longer from the photo.
                timeFromPhoto.current = false;
                // Save the typed date and time.
                setCapturedAt(event.target.value);
              }}
            />
          </label>

          {/* Block: form-level error alert shown above the submit button. */}
          {error && <p className="form-error" role="alert">{error}</p>}
          {/* Block: duplicate notice that links to the existing viewpoint. */}
          {duplicate && <DuplicateNotice viewpoint={duplicate} />}

          {/* Block: submit button; disabled while any action is busy. */}
          <Button
            className="upload-submit"
            // Block double submits while busy.
            disabled={submitting || readingMedia || requestingCamera || recording}
            type="submit"
          >
            {/* Show a spinner and a saving label while the save runs. */}
            {submitting ? (
              <>
                <LoaderCircle className="spinner" size={17} aria-hidden="true" />
                <span>Submitting…</span>
              </>
            ) : (
              <>
                {/* Default label for the submit button. */}
                <span>Publish viewpoint</span>
                {/* Decorative arrow, hidden from screen readers. */}
                <span aria-hidden="true">↗</span>
              </>
            )}
          </Button>
        </form>
      </div>
    </main>
  );
}