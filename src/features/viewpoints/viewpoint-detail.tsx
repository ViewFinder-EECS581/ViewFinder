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
import { OwnerTools } from "@/features/manage/owner-tools";
import { ReportForm } from "@/features/manage/report-form";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ImageRow = { id: string; image_url: string; user_id: string | null; position: number };

async function deletePhoto(viewpointId: string, imageId: string) {
  if (!window.confirm("Delete this photo? This can't be undone.")) return;
  const response = await fetch(`/api/viewpoints/${encodeURIComponent(viewpointId)}/photos`, {
    method: "DELETE",
    body: JSON.stringify({ imageId }),
  }).catch(() => null);
  if (response?.ok) return window.location.reload();
  const result = (await response?.json().catch(() => null)) as { error?: string } | null;
  window.alert(result?.error ?? "The photo could not be removed. Try again.");
}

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
  const submitted = viewpoint && "userId" in viewpoint ? (viewpoint as SubmittedViewpoint) : undefined;
  const ownerId = submitted?.userId;
  const auth = useAuthSession();
  const [extras, setExtras] = useState<{ id: string; profileName?: string; images: ImageRow[] }>({
    id: "",
    images: [],
  });

  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    Promise.all([
      supabase.from("profiles").select("display_name").eq("id", ownerId).maybeSingle(),
      supabase.from("viewpoint_images").select("id,image_url,user_id,position").eq("viewpoint_id", normalizedId),
    ]).then(([profile, images]) => {
      if (active) {
        setExtras({ id: normalizedId, profileName: profile.data?.display_name, images: images.data ?? [] });
      }
    });
    return () => {
      active = false;
    };
  }, [ownerId, normalizedId]);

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
  const userId = auth.user?.id;
  const ownExtras = extras.id === viewpoint.id ? extras : undefined;
  const galleryItems = images.map((image, index) => {
    const row = ownExtras?.images.find(
      (candidate) =>
        candidate.image_url === image &&
        candidate.position > 0 &&
        userId &&
        (candidate.user_id === userId || ownerId === userId),
    );
    return {
      src: getDetailImageUrl(image),
      thumbnail: image,
      alt:
        images.length > 1
          ? `${mediaAlt} (${index + 1} of ${images.length})`
          : mediaAlt,
      isVideo: isVideoMediaUrl(image),
      onDelete: row && (() => void deletePhoto(viewpoint.id, row.id)),
    };
  });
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
              Shared by{" "}
              <strong>
                {ownExtras?.profileName ? (
                  <Link href={`/profiles/${ownerId}`}>{ownExtras.profileName}</Link>
                ) : (
                  creator
                )}
              </strong>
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
          {submitted &&
            (userId === ownerId ? (
              <OwnerTools viewpoint={submitted} />
            ) : (
              <ReportForm viewpointId={viewpoint.id} />
            ))}
        </div>
      </article>
      <ReviewSection viewpointId={viewpoint.id} />
    </main>
  );
}
