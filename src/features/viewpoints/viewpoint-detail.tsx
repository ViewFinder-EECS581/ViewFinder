/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/viewpoint-detail.tsx
 * Description: Detail page for one viewpoint: loads its record, owner profile and extra photos, then renders the gallery, description, actions, owner tools or report form, and reviews.
 * Inputs: id prop from the route; auth session from useAuthSession; viewpoint from the local store; profile and viewpoint_images rows from Supabase.
 * Outputs: Renders the loading, error, not-found, or full detail page; deletePhoto calls the photos DELETE API and reloads the page or shows an alert.
 * Author: Ibaad Khatib
 * Collaborators: Zain Cheema, Aiman Boullaouz, Heidi Schieb, Lily Tran, Alice Mungamuri
 * Other sources: Claude Code (AI assistant), GitHub Copilot, Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-11-19
 */

// Directive: client component, since it reads auth state and fetches data in the browser
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ImagePlus,
  MapPin,
  Navigation,
  UserRound,
} from "lucide-react";
import {
  fetchSubmittedViewpoint,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import type { Viewpoint } from "@/lib/mock-viewpoints";
import { categoriesForValues } from "@/lib/categories";
import { RichText } from "@/features/viewpoints/rich-text";
import { getDirectionsUrl } from "@/features/viewpoints/directions";
import {
  formatCapturedAt,
  formatCoordinates,
  getCreatorName,
  getDetailImageUrl,
  getPhotoAltText,
  getViewpointImages,
  isVideoMediaUrl,
  normalizeViewpointId,
} from "@/features/viewpoints/detail-model";
import { MediaGallery } from "@/features/viewpoints/media-gallery";
import { FavoriteButton } from "@/features/viewpoints/favorite-button";
import { ShareButton } from "@/features/viewpoints/share-button";
import { ReviewSection } from "@/features/viewpoints/review-section";
import { OwnerTools } from "@/features/manage/owner-tools";
import { ReportForm } from "@/features/manage/report-form";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

// Block: shape of one viewpoint_images row; used to decide which photos the user may delete
type ImageRow = { id: string; image_url: string; user_id: string | null; position: number };

// Block: deletes one uploaded photo after confirmation, then reloads the page or shows the error
async function deletePhoto(viewpointId: string, imageId: string) {
  // Stop if the user cancels the browser confirm dialog
  if (!window.confirm("Delete this photo? This can't be undone.")) return;
  // Call the photos API with the viewpoint and image id; the server checks permission again
  const response = await fetch(`/api/viewpoints/${encodeURIComponent(viewpointId)}/photos`, {
    method: "DELETE",
    body: JSON.stringify({ imageId }),
  // A network failure becomes null, so the code below treats it like a failed response
  }).catch(() => null);
  // On success reload the page so the gallery shows the updated photo list
  if (response?.ok) return window.location.reload();
  // Read the error body from the API; a failed or empty body yields null
  const result = (await response?.json().catch(() => null)) as { error?: string } | null;
  // Show the server's error text when there is one, otherwise a generic message
  window.alert(result?.error ?? "The photo could not be removed. Try again.");
}

// Block: top bar with the wordmark and back link, shared by the loaded, loading and error views
function DetailHeader() {
  return (
    <header className="detail-header">
      {/* Wordmark link back to the map, labelled for screen readers */}
      <Link className="wordmark" href="/" aria-label="ViewFinder map">
        <span className="brand-mark" aria-hidden="true">
          <MapPin size={14} strokeWidth={1.7} />
        </span>
        <span>viewfinder</span>
      </Link>
      {/* Back to map link in the header */}
      <Link className="upload-back" href="/">
        <ArrowLeft size={16} aria-hidden="true" /> Back to map
      </Link>
    </header>
  );
}

// Block: skeleton placeholder shown while the viewpoint loads, so the layout does not jump
function DetailLoading() {
  return (
    // Busy region for the loading page
    <main className="detail-shell" aria-busy="true">
      <DetailHeader />
      {/* Status region that tells screen readers the viewpoint is loading */}
      <div className="detail-layout" role="status">
        {/* Visually hidden text for screen readers, since the skeleton blocks are hidden from them */}
        <span className="sr-only">Loading viewpoint…</span>
        {/* Skeleton blocks are hidden from assistive technology; they only give visual structure */}
        <div
          className="detail-skeleton detail-skeleton-image"
          aria-hidden="true"
        />
        <div className="detail-copy" aria-hidden="true">
          <div className="detail-skeleton detail-skeleton-line short" />
          <div className="detail-skeleton detail-skeleton-title" />
          <div className="detail-skeleton detail-skeleton-line" />
          <div className="detail-skeleton detail-skeleton-line" />
          <div className="detail-skeleton detail-skeleton-line medium" />
        </div>
      </div>
    </main>
  );
}

// Block: not-found view when no viewpoint matches the id
function DetailNotFound() {
  return (
    <main className="detail-shell detail-not-found">
      <p className="eyebrow">Nothing here</p>
      <h1>We couldn&apos;t find that viewpoint.</h1>
      <p>It may have moved, or the link may be incomplete.</p>
      <Link className="detail-back-link" href="/">
        Back to the map
      </Link>
    </main>
  );
}

// Block: detail page for one viewpoint; looks it up, then renders the layout
export function ViewpointDetail({ id }: { id: string }) {
  // Normalize the URL id so case and encoding differences still match the same viewpoint
  const normalizedId = normalizeViewpointId(id);
  // Lookup state: which id it is for, its status, the viewpoint found, and any error message
  const [lookup, setLookup] = useState<{
    id: string;
    status: "loading" | "done" | "error";
    viewpoint: Viewpoint | SubmittedViewpoint | null;
    error?: string;
  // Start in the loading state for the normalized id, so no stale data flashes
  }>({ id: normalizedId, status: "loading", viewpoint: null });

  // Block: effect that loads the viewpoint from the local store, re-running when the id changes
  useEffect(() => {
    // Stale-guard flag so an old response cannot overwrite the result for a newer id
    let active = true;
    // Look the viewpoint up among the submitted viewpoints by id
    fetchSubmittedViewpoint(normalizedId)
      // Only apply the result if this effect is still current
      .then((submitted) => {
        if (active) {
          // Store the found viewpoint, or null when no viewpoint has that id
          setLookup({
            id: normalizedId,
            status: "done",
            viewpoint: submitted ?? null,
          });
        }
      })
      // Store the error message if the lookup throws
      .catch((error: unknown) => {
        if (active) {
          setLookup({
            id: normalizedId,
            status: "error",
            viewpoint: null,
            // Keep the error text; non-Error values get a generic message
            error:
              error instanceof Error
                ? error.message
                : "Could not load this viewpoint.",
          });
        }
      });

    // Cleanup marks this lookup as stale when the id changes or the page unmounts
    return () => {
      active = false;
    };
  }, [normalizedId]);

  // Block: derived state; ignores a lookup result that belongs to a previous id
  const lookupMatchesId = lookup.id === normalizedId;
  // Use the viewpoint only when the lookup was for the current id; otherwise treat it as missing
  const viewpoint = lookupMatchesId ? lookup.viewpoint : null;
  // Show the loading view until the lookup for this id has finished
  const loading = !lookupMatchesId || lookup.status === "loading";
  // Error text only applies to the current id
  const loadError =
    lookupMatchesId && lookup.status === "error" ? lookup.error : "";
  // Submitted viewpoints carry a userId field; this detects them and narrows the type
  const submitted = viewpoint && "userId" in viewpoint ? (viewpoint as SubmittedViewpoint) : undefined;
  // Owner id of a submitted viewpoint, used to load the profile and check ownership
  const ownerId = submitted?.userId;
  // Auth state from the shared session hook
  const auth = useAuthSession();
  // Extra data for the viewpoint: owner profile name and uploaded photo rows, tagged with its id
  const [extras, setExtras] = useState<{ id: string; profileName?: string; images: ImageRow[] }>({
    id: "",
    images: [],
  });

  // Block: loads the owner's display name and the viewpoint's photo rows once the owner id is known
  useEffect(() => {
    // Nothing to fetch for sample viewpoints, which have no owner
    if (!ownerId) return;
    // Stale-guard flag for this extras load
    let active = true;
    // One browser Supabase client for both queries
    const supabase = createSupabaseBrowserClient();
    // Run the profile and photo-row queries in parallel
    Promise.all([
      // Owner's display name from the profiles table; maybeSingle allows zero rows
      supabase.from("profiles").select("display_name").eq("id", ownerId).maybeSingle(),
      // This viewpoint's uploaded photo rows, used for the delete buttons
      supabase.from("viewpoint_images").select("id,image_url,user_id,position").eq("viewpoint_id", normalizedId),
    // Once both queries return, store them tagged with the viewpoint id
    ]).then(([profile, images]) => {
      if (active) {
        // Tag the extras with the id so they are ignored after navigating to another viewpoint
        setExtras({ id: normalizedId, profileName: profile.data?.display_name, images: images.data ?? [] });
      }
    });
    // Cleanup marks this extras load as stale when the owner or id changes
    return () => {
      active = false;
    };
  }, [ownerId, normalizedId]);

  // Show the loading skeleton until the lookup finishes
  if (loading) return <DetailLoading />;

  // Block: error view when the lookup failed, with a link back to the map
  if (loadError) {
    return (
      <main className="detail-shell detail-not-found">
        <p className="eyebrow">Couldn&apos;t load this place</p>
        {/* Error heading shows the failure message in place of the page */}
        <h1>{loadError}</h1>
        <Link className="detail-back-link" href="/">
          Back to the map
        </Link>
      </main>
    );
  }

  // Block: not-found view when the lookup finished but no viewpoint matched
  if (!viewpoint) {
    return <DetailNotFound />;
  }

  // Creator name for the "Shared by" line, taken from the viewpoint's own data
  const creator = getCreatorName(viewpoint);
  // Formatted capture date; empty when there is no capture time
  const capturedAt = formatCapturedAt(viewpoint.capturedAt);
  // True when the media URL is a video, which changes the wording and alt text
  const isVideo = isVideoMediaUrl(viewpoint.image);
  // Alt text for the main media: video wording or photo wording
  const mediaAlt = isVideo
    ? `Video of ${viewpoint.name}, a viewpoint in ${viewpoint.area}`
    : getPhotoAltText(viewpoint);
  // Every image of this viewpoint, including the extra uploaded photos
  const images = getViewpointImages(viewpoint);
  // Current user id, undefined when signed out, used for delete permission checks
  const userId = auth.user?.id;
  // Use the loaded extras only when they belong to this viewpoint, otherwise none
  const ownExtras = extras.id === viewpoint.id ? extras : undefined;
  // Block: builds gallery items; a delete action is added only for photos the user may remove
  const galleryItems = images.map((image, index) => {
    // Find this image's upload row among the extras, if the viewpoint has one
    const row = ownExtras?.images.find(
      (candidate) =>
        candidate.image_url === image &&
        // Position above zero marks an uploaded extra, so the main photo is never deletable
        candidate.position > 0 &&
        // Deleting needs a signed-in user
        userId &&
        // Allowed for the uploader of the photo or for the viewpoint owner
        (candidate.user_id === userId || ownerId === userId),
    );
    // Gallery item for this image: source, thumbnail and alt text
    return {
      // Full-size source URL derived from the stored image URL
      src: getDetailImageUrl(image),
      // Thumbnail uses the original image URL
      thumbnail: image,
      alt:
        // Numbered alt text when there are several images, otherwise the plain alt text
        images.length > 1
          ? `${mediaAlt} (${index + 1} of ${images.length})`
          : mediaAlt,
      // Flags the item as video so the gallery plays it instead of showing an image
      isVideo: isVideoMediaUrl(image),
      // Delete handler exists only when a row was found; otherwise it is undefined
      onDelete: row && (() => void deletePhoto(viewpoint.id, row.id)),
    };
  });
  // Category labels for the viewpoint, looked up from its stored category values
  const categoryLabels = categoriesForValues(viewpoint.categories ?? []).map(
    ({ label }) => label,
  );

  // Block: main page JSX; header, gallery, copy column with details, owner tools, and reviews
  return (
    <main className="detail-shell">
      <DetailHeader />
      {/* Article labelled by the title, so screen readers announce the place name */}
      <article className="detail-layout" aria-labelledby="viewpoint-title">
        {/* Photo and video gallery, keyed by viewpoint id so it resets when the place changes */}
        <MediaGallery
          key={viewpoint.id}
          // Gallery items built above, with optional delete actions
          items={galleryItems}
          label={`Photos of ${viewpoint.name}`}
        />
        {/* Left column holds the text: title, owner, date, categories, description and actions */}
        <div className="detail-copy">
          {/* Area name as the small eyebrow above the title */}
          <p className="eyebrow">{viewpoint.area}</p>
          {/* Main heading with the viewpoint's name, linked to the article by id */}
          <h1 id="viewpoint-title">{viewpoint.name}</h1>
          {/* Favorite toggle for this viewpoint */}
          <FavoriteButton viewpointId={viewpoint.id} />
          {/* Creator line; links to the owner's profile when the profile name has loaded */}
          <p className="detail-creator">
            <UserRound size={15} aria-hidden="true" />
            <span>
              Shared by{" "}
              <strong>
                {/* Use the profile name link when available, otherwise the creator name from the data */}
                {ownExtras?.profileName ? (
                  // Link to the owner's public profile page
                  <Link href={`/profiles/${ownerId}`}>{ownExtras.profileName}</Link>
                ) : (
                  creator
                )}
              </strong>
            </span>
          </p>
          {/* Capture date shown only when there is one; videos say Recorded, photos say Photographed */}
          {capturedAt && (
            <p className="detail-captured">
              {isVideo ? "Recorded" : "Photographed"} {capturedAt}
            </p>
          )}
          {/* Category list appears only when the viewpoint has categories */}
          {categoryLabels.length > 0 && (
            <ul className="viewpoint-category-list" aria-label="Categories">
              {/* One list item per category label, keyed by the label */}
              {categoryLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
          {/* Rich text description when present, otherwise the plain note of a sample viewpoint */}
          {"description" in viewpoint ? (
            // Render the stored rich-text description
            <RichText value={viewpoint.description} />
          ) : (
            // Sample viewpoints store a plain note instead of rich text
            <p className="detail-description">{viewpoint.note}</p>
          )}
          {/* Upload link only for submitted viewpoints, since sample places cannot take photos */}
          {submitted && (
            <p>
              {/* Link to the photo upload page for this viewpoint */}
              <Link
                className="directions-link"
                href={`/viewpoints/${encodeURIComponent(viewpoint.id)}/photos`}
              >
                <ImagePlus aria-hidden="true" size={16} />
                <span>Upload more photos</span>
              </Link>
            </p>
          )}
          {/* Location row with the coordinates; the label is visually hidden for screen readers */}
          <div className="detail-location">
            {/* Map pin icon beside the coordinates */}
            <MapPin size={16} aria-hidden="true" />
            {/* Visually hidden label so screen readers announce the coordinates */}
            <span className="sr-only">Coordinates: </span>
            <span>
              {/* Coordinates formatted for display */}
              {formatCoordinates(viewpoint.latitude, viewpoint.longitude)}
            </span>
          </div>
          {/* Directions link that opens the map app in a new tab */}
          <a
            className="directions-link"
            // Builds the directions URL from the viewpoint's coordinates
            href={getDirectionsUrl(viewpoint.latitude, viewpoint.longitude)}
            // noopener stops the new tab from reaching back into this page
            rel="noopener noreferrer"
            target="_blank"
          >
            <Navigation aria-hidden="true" size={16} />
            <span>Get directions</span>
            {/* Screen reader text noting that the directions link opens in a new tab */}
            <span className="sr-only">
              {" "}
              to {viewpoint.name} (opens in a new tab)
            </span>
          </a>
          {/* Share button with the viewpoint's id and name */}
          <ShareButton
            viewpointId={viewpoint.id}
            viewpointName={viewpoint.name}
          />
          {/* Owners get management tools; everyone else gets the report form, and only submitted places apply */}
          {submitted &&
            (userId === ownerId ? (
              // Owner tools to edit or manage this submitted viewpoint
              <OwnerTools viewpoint={submitted} />
            ) : (
              // Report form for visitors who are not the owner
              <ReportForm viewpointId={viewpoint.id} />
            ))}
        </div>
      </article>
      {/* Review section for this viewpoint, rendered below the main layout */}
      <ReviewSection viewpointId={viewpoint.id} />
    </main>
  // Returns the whole detail page: header, article layout, and review section
  );
}
