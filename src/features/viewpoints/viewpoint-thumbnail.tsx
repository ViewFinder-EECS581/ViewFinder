/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/viewpoint-thumbnail.tsx
 * Description: Shows a viewpoint photo using its smaller thumbnail when available, falls back to the original on load failure, and shows a placeholder when nothing loads.
 * Inputs: Props src (photo URL), alt (text description) and optional className.
 * Outputs: Renders an img element for the current URL, or a "Photo unavailable" placeholder box when loading failed or src is empty.
 * Author: Aayush Gajakas
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation, Lucide icons documentation
 * Creation date: 2026-12-09
 */

"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { getThumbnailUrl } from "@/features/upload/media-paths";

// Block: props for the thumbnail, the image source, its alt text and an optional class name
type ViewpointThumbnailProps = {
  src: string;
  alt: string;
  className?: string;
};

// Block: outer wrapper that keys the inner component by src, so a new photo resets its state
export function ViewpointThumbnail(
  props: ViewpointThumbnailProps,
) {
  // Keying by src makes React remount the inner component whenever the photo changes
  return <ThumbnailImage key={props.src} {...props} />;
}

// Block: inner thumbnail that starts on the smaller thumbnail URL and falls back to the original
function ThumbnailImage({
  src,
  alt,
  className,
}: ViewpointThumbnailProps) {
  // Derives the thumbnail URL from the original, or null when no thumbnail can be derived
  const thumbnail = getThumbnailUrl(src);

  // Tracks the URL shown now, starting on the thumbnail when one exists, otherwise the original
  const [currentSrc, setCurrentSrc] = useState(
    thumbnail ?? src,
  );

  // Tracks whether both the thumbnail and the original image failed to load
  const [failed, setFailed] = useState(false);

  // Block: runs when the browser cannot load the current image URL
  function handleError() {
    // If the thumbnail failed, retry once with the full-size original
    if (currentSrc !== src) {
      // Switches to the original URL after the thumbnail fails
      setCurrentSrc(src);
    } else {
      // The original failed too, so the photo is marked unavailable
      setFailed(true);
    }
  }

  // Shows the placeholder when loading failed or there is no source at all
  if (failed || !src) {
    return (
      // Placeholder box that fills the same space as the photo so the layout does not jump
      <div
        className={className}
        role="img"
        aria-label={`${alt} — photo unavailable`}
        // Inline styles center the icon and text and make the box fill its parent
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: "8px",
          width: "100%",
          height: "100%",
        }}
      >
        {/* Icon in the placeholder, hidden from assistive tech since the aria label already names the state */}
        <ImageOff size={24} aria-hidden="true" />
        {/* Visible text for sighted people; screen readers get the aria label instead */}
        <span>Photo unavailable</span>
      </div>
    );
  }

  // Renders the image itself when a source is available and has not failed
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      // Points at the current URL, which changes if the thumbnail falls back to the original
      src={currentSrc}
      // Alt text describes the photo for screen readers
      alt={alt}
      // Defers offscreen images until they near the viewport to save bandwidth
      loading="lazy"
      // Lets the browser decode the image off the main thread so scrolling stays smooth
      decoding="async"
      // On error, moves to the original or marks the photo as failed
      onError={handleError}
    />
  );
}