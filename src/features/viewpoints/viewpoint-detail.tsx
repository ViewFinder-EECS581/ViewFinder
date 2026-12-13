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
  getMockViewpoint,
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

function DetailHeader() {
  return (
    <header className="detail-header">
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
  );
}

function DetailLoading() {
  return (
    <main className="detail-shell" aria-busy="true">
      <DetailHeader />
      <div className="detail-layout" role="status">
        <span className="sr-only">Loading viewpoint…</span>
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

function DetailNotFound() {
  return (
    <main className="detail-shell detail-not-found">
      <p className="eyebrow">Nothing here</p>
      <h1>We couldn&apos;t find that viewpoint.</h1>
      <p>It may have moved, or the link may be incomplete.</p>
      <Link className="detail-back-link" href="/map">
        Back to the map
      </Link>
    </main>
  );
}

export function ViewpointDetail({ id }: { id: string }) {
  const normalizedId = normalizeViewpointId(id);
  const [lookup, setLookup] = useState<{
    id: string;
    status: "loading" | "done" | "error";
    viewpoint: Viewpoint | SubmittedViewpoint | null;
    error?: string;
  }>(() => {
    const mock = getMockViewpoint(normalizedId);
    return {
      id: normalizedId,
      status: mock ? "done" : "loading",
      viewpoint: mock ?? null,
    };
  });
  const mockViewpoint = getMockViewpoint(normalizedId);

  useEffect(() => {
    let active = true;
    if (mockViewpoint) return;
    fetchSubmittedViewpoint(normalizedId)
      .then((submitted) => {
        if (active) {
          setLookup({
            id: normalizedId,
            status: "done",
            viewpoint: submitted ?? null,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLookup({
            id: normalizedId,
            status: "error",
            viewpoint: null,
            error:
              error instanceof Error
                ? error.message
                : "Could not load this viewpoint.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [mockViewpoint, normalizedId]);

  const lookupMatchesId = lookup.id === normalizedId;
  const viewpoint =
    mockViewpoint ?? (lookupMatchesId ? lookup.viewpoint : null);
  const loading =
    !mockViewpoint && (!lookupMatchesId || lookup.status === "loading");
  const loadError =
    lookupMatchesId && lookup.status === "error" ? lookup.error : "";

  if (loading) return <DetailLoading />;

  if (loadError) {
    return (
      <main className="detail-shell detail-not-found">
        <p className="eyebrow">Couldn&apos;t load this place</p>
        <h1>{loadError}</h1>
        <Link className="detail-back-link" href="/map">
          Back to the map
        </Link>
      </main>
    );
  }

  if (!viewpoint) {
    return <DetailNotFound />;
  }

  const creator = getCreatorName(viewpoint);
  const capturedAt = formatCapturedAt(viewpoint.capturedAt);
  const isVideo = isVideoMediaUrl(viewpoint.image);
  const mediaAlt = isVideo
    ? `Video of ${viewpoint.name}, a viewpoint in ${viewpoint.area}`
    : getPhotoAltText(viewpoint);
  const images = getViewpointImages(viewpoint);
  const galleryItems = images.map((image, index) => ({
    src: getDetailImageUrl(image),
    thumbnail: image,
    alt:
      images.length > 1
        ? `${mediaAlt} (${index + 1} of ${images.length})`
        : mediaAlt,
    isVideo: isVideoMediaUrl(image),
  }));
  const categoryLabels = categoriesForValues(viewpoint.categories ?? []).map(
    ({ label }) => label,
  );

  return (
    <main className="detail-shell">
      <DetailHeader />
      <article className="detail-layout" aria-labelledby="viewpoint-title">
        <MediaGallery
          key={viewpoint.id}
          items={galleryItems}
          label={`Photos of ${viewpoint.name}`}
        />
        <div className="detail-copy">
          <p className="eyebrow">{viewpoint.area}</p>
          <h1 id="viewpoint-title">{viewpoint.name}</h1>
          <FavoriteButton viewpointId={viewpoint.id} />
          <p className="detail-creator">
            <UserRound size={15} aria-hidden="true" />
            <span>
              Shared by <strong>{creator}</strong>
            </span>
          </p>
          {capturedAt && (
            <p className="detail-captured">
              {isVideo ? "Recorded" : "Photographed"} {capturedAt}
            </p>
          )}
          {categoryLabels.length > 0 && (
            <ul className="viewpoint-category-list" aria-label="Categories">
              {categoryLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
          {"description" in viewpoint ? (
            <RichText value={viewpoint.description} />
          ) : (
            <p className="detail-description">{viewpoint.note}</p>
          )}
          {!mockViewpoint && (
            <p>
              <Link
                className="directions-link"
                href={`/viewpoints/${encodeURIComponent(viewpoint.id)}/photos`}
              >
                <ImagePlus aria-hidden="true" size={16} />
                <span>Upload more photos</span>
              </Link>
            </p>
          )}
          <div className="detail-location">
            <MapPin size={16} aria-hidden="true" />
            <span className="sr-only">Coordinates: </span>
            <span>
              {formatCoordinates(viewpoint.latitude, viewpoint.longitude)}
            </span>
          </div>
          <a
            className="directions-link"
            href={getDirectionsUrl(viewpoint.latitude, viewpoint.longitude)}
            rel="noopener noreferrer"
            target="_blank"
          >
            <Navigation aria-hidden="true" size={16} />
            <span>Get directions</span>
            <span className="sr-only">
              {" "}
              to {viewpoint.name} (opens in a new tab)
            </span>
          </a>
          <ShareButton
            viewpointId={viewpoint.id}
            viewpointName={viewpoint.name}
          />
        </div>
      </article>
      <ReviewSection viewpointId={viewpoint.id} />
    </main>
  );
}
