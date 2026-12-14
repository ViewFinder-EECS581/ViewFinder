/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/media-gallery.tsx
 * Description: Client gallery that shows photos or a video with arrows, counter, thumbnails, swipe, keyboard navigation and a full screen dialog.
 * Inputs: items (GalleryItem array), label, optional controlled index and onIndexChange callback.
 * Outputs: Renders the gallery; calls onIndexChange and item.onDelete when triggered; opens a native modal dialog on expand.
 * Author: Heidi Schieb
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), React documentation, Lucide icons documentation
 * Creation date: 2026-12-09
 */

"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ChevronLeft, ChevronRight, Expand, MapPin, Trash2, X } from "lucide-react";
import styles from "./media-gallery.module.css";

// Block: Shape of one gallery entry: media URL, alt text, video flag, thumbnail and delete handler
export type GalleryItem = {
  // Full media URL for the main stage
  src: string;
  // Accessible description used as the img alt or the video label
  alt: string;
  // True for video items, which use a video element and get no expand button
  isVideo: boolean;
  /** Smaller rendition for the thumbnail strip; defaults to src. */
  thumbnail?: string;
  // Optional delete callback; when present a delete button is shown over the media
  onDelete?: () => void;
};

// Block: Props for the gallery: items, a label for screen readers, and an optional controlled index
type MediaGalleryProps = {
  items: GalleryItem[];
  // Items to show, in order; the first is the cover
  label: string;
  /** Pass both to control which item is showing from outside. */
  index?: number;
  onIndexChange?: (index: number) => void;
// Callback fired whenever the user moves to another item, so the parent can stay in sync
};

// Horizontal drag distance in pixels that counts as a swipe rather than a tap
const SWIPE_DISTANCE = 40;

// Block: Renders one image or video with a loading placeholder and an error state for failed media
function GalleryMedia({ item }: { item: GalleryItem }) {
  // Whether the media has finished loading; drives the loading placeholder and fade-in class
  const [loaded, setLoaded] = useState(false);
  // Set when the media fails to load, which swaps in the error message
  const [failed, setFailed] = useState(false);
  // Class switches to loaded once the media is ready, for a fade-in style
  const className = loaded ? "detail-image loaded" : "detail-image";

  return (
    <>
      {/* Show the loading hint only while the media is neither loaded nor failed */}
      {!loaded && !failed && (
        <div className="detail-image-loading" role="status">
          Loading {item.isVideo ? "video" : "photo"}…
        </div>
      )}
      {/* Failed media shows an error alert instead of a broken image */}
      {failed ? (
        <div className="detail-image-error" role="alert">
          <MapPin size={22} aria-hidden="true" />
          <span>The media couldn&apos;t be loaded.</span>
        </div>
      // Videos use the native player with controls; metadata preload keeps the page light
      ) : item.isVideo ? (
        <video
          aria-label={item.alt}
          className={className}
          controls
          playsInline
          preload="metadata"
          src={item.src}
          // Mark loaded once enough video data is ready to show a frame
          onLoadedData={() => setLoaded(true)}
          // Show the error alert if the video source cannot be played
          onError={() => setFailed(true)}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={className}
          src={item.src}
          alt={item.alt}
          decoding="async"
          draggable={false}
          // An image can finish loading before React attaches onLoad.
          // Callback ref catches images that finished before React attached onLoad, so they are not stuck
          ref={(image) => {
            // A completed image with a real width counts as loaded, covering the cached case
            if (image?.complete && image.naturalWidth > 0) setLoaded(true);
          }}
          // onLoad marks the image loaded on the normal load path
          onLoad={() => setLoaded(true)}
          // onError shows the error state when the image URL fails
          onError={() => setFailed(true)}
        />
      )}
    </>
  );
}

// Block: Main gallery component: stage, arrows, counter, thumbnails and a full screen dialog
export function MediaGallery({ items, label, index, onIndexChange }: MediaGalleryProps) {
  // Own index used only when the parent does not control the index
  const [ownIndex, setOwnIndex] = useState(0);
  // Whether the full screen dialog is open
  const [expanded, setExpanded] = useState(false);
  // Ref to the dialog element so it can be opened and closed imperatively
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Start x position of a pointer drag, null when no drag is active
  const swipeStart = useRef<number | null>(null);
  // Set when a drag just ended as a swipe, so the click that follows does not open the lightbox
  const swiped = useRef(false);

  // Number of items in the gallery
  const count = items.length;
  // Clamp the index into range; a controlled index wins, else own index; guards against empty lists
  const current = Math.max(0, Math.min(index ?? ownIndex, count - 1));
  // The item currently shown, or undefined when the list is empty
  const item = items[current];
  // Arrows and thumbnails only appear with more than one item
  const many = count > 1;

  // Block: Opens the native modal dialog whenever expanded flips true, guarding against reopening
  useEffect(() => {
    // Read the dialog ref at effect time
    const dialog = dialogRef.current;
    // Open as a modal dialog only when expanded and not already open
    if (expanded && dialog && !dialog.open) dialog.showModal();
  }, [expanded]);

  // Block: Moves to another item, wrapping at both ends, and notifies the parent of the new index
  function show(next: number) {
    // Wraps around at both ends.
    // Modulo with the added count wraps negative and past-the-end indexes into range
    const wrapped = (next + count) % count;
    // Remember the index locally so arrows work without a controlling parent
    setOwnIndex(wrapped);
    // Tell the parent about the change, if it passed a handler
    onIndexChange?.(wrapped);
  }

  // Block: Keyboard navigation with left and right arrows, skipped for videos so the player can seek
  function handleKeyDown(event: KeyboardEvent) {
    // Leave the arrow keys to the video player for seeking.
    // Ignore keys for single items and when the key came from a video player
    if (!many || event.target instanceof HTMLVideoElement) return;
    // Left arrow goes to the previous item
    if (event.key === "ArrowLeft") show(current - 1);
    // Right arrow goes to the next item
    else if (event.key === "ArrowRight") show(current + 1);
    // Other keys are left alone and not prevented
    else return;
    // Stop the arrow key from also scrolling the page
    event.preventDefault();
  }

  // Block: Pointer handlers that detect horizontal swipes on the stage and in the full screen view
  const swipeHandlers = {
    onPointerDown(event: PointerEvent) {
      // Reset the swipe flag at drag start so the previous swipe does not block this tap
      swiped.current = false;
      // Remember where the pointer went down
      swipeStart.current = event.clientX;
    },
    // Pointer up measures the drag distance and moves the carousel past the swipe threshold
    onPointerUp(event: PointerEvent) {
      // Ignore releases when there is a single item or no matching pointer down
      if (!many || swipeStart.current === null) return;
      // Horizontal distance from the drag start to where the pointer was released
      const distance = event.clientX - swipeStart.current;
      // Clear the start point so the next pointer down starts fresh
      swipeStart.current = null;
      // Drags shorter than the swipe distance count as taps, not swipes
      if (Math.abs(distance) < SWIPE_DISTANCE) return;
      // Mark the drag as a swipe so the trailing click does not open the lightbox
      swiped.current = true;
      // Negative distance is a left swipe, which moves to the next item
      show(current + (distance < 0 ? 1 : -1));
    },
  };

  // No item to show, so render a placeholder message instead of the stage
  if (!item) {
    return (
      <div className="detail-image-wrap">
        <div className="detail-image-error">No photos yet.</div>
      </div>
    );
  }

  // Previous and next arrows plus a counter, only when there are several items
  const arrows = many && (
    <>
      {/* Previous arrow button, wraps to the last item when on the first */}
      <button
        aria-label="Previous photo"
        className={`${styles.arrow} ${styles.previous}`}
        onClick={() => show(current - 1)}
        type="button"
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      {/* Next arrow button, wraps to the first item after the last */}
      <button
        aria-label="Next photo"
        className={`${styles.arrow} ${styles.next}`}
        onClick={() => show(current + 1)}
        type="button"
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
      {/* Position counter, announced politely as the user moves through photos */}
      <p className={styles.counter} aria-live="polite">
        {current + 1} / {count}
      </p>
    </>
  );

  // Block: Thumbnail strip with one button per item; the current item is marked with aria-current
  const thumbnails = many && (
    <ul className={styles.thumbnails} aria-label="Choose a photo">
      {items.map((thumbnail, position) => (
        // Key combines position and src so duplicate URLs still get unique keys
        <li key={`${position}-${thumbnail.src}`}>
          {/* Thumbnail button; tapping it jumps to that item */}
          <button
            // aria-current marks the thumbnail for the photo on screen
            aria-current={position === current ? "true" : undefined}
            aria-label={`Show photo ${position + 1}`}
            className={styles.thumbnail}
            onClick={() => show(position)}
            type="button"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" loading="lazy" src={thumbnail.thumbnail ?? thumbnail.src} />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <section
      aria-label={label}
      // Carousel role only for multi item galleries
      aria-roledescription={many ? "carousel" : undefined}
      className={styles.gallery}
      // Arrow keys on the whole gallery region move between items
      onKeyDown={handleKeyDown}
    >
      {/* Frame holds the stage and the overlaid buttons */}
      <div className={styles.frame}>
        <div
          className={`detail-image-wrap ${styles.stage}`}
          // Clicking the stage opens full screen, except for images right after a swipe and for videos
          onClick={() => {
            if (!item.isVideo && !swiped.current) setExpanded(true);
          }}
          // Pointer handlers spread onto the stage for swipe detection
          {...swipeHandlers}
        >
          {/* Key on the item src resets the loading state when the item changes */}
          <GalleryMedia key={item.src} item={item} />
        </div>
        {arrows}
        {/* Show the expand button only for photos, not videos */}
        {!item.isVideo && (
          <button
            aria-label="View full screen"
            className={styles.expand}
            onClick={() => setExpanded(true)}
            type="button"
          >
            <Expand size={18} aria-hidden="true" />
          </button>
        )}
        {/* Delete button shown only when the parent supplied a delete handler */}
        {item.onDelete && (
          <button aria-label="Delete this photo" className="manage-photo-delete" onClick={item.onDelete} type="button">
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {thumbnails}

      {/* Full screen dialog only exists while expanded, so it opens fresh each time */}
      {expanded && (
        <dialog
          aria-label={`${label}, full screen`}
          className={styles.lightbox}
          // Closing the dialog natively (Escape) resets expanded so the state matches
          onClose={() => setExpanded(false)}
          ref={dialogRef}
        >
          {/* Close button; autoFocus puts keyboard focus on it when the dialog opens */}
          <button
            aria-label="Close full screen"
            autoFocus
            className={styles.close}
            // Clicking close closes the native dialog element
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            <X size={22} aria-hidden="true" />
          </button>
          <div className={styles.lightboxFrame}>
            {/* Lightbox stage also takes swipes, so drags in full screen change items */}
            <div className={styles.lightboxStage} {...swipeHandlers}>
              {/* Videos in the lightbox get native controls */}
              {item.isVideo ? (
                <video aria-label={item.alt} controls playsInline src={item.src} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img alt={item.alt} draggable={false} src={item.src} />
              )}
            </div>
            {/* Arrows repeated inside the lightbox */}
            {arrows}
          </div>
          {/* Thumbnail strip repeated under the lightbox image */}
          {thumbnails}
        </dialog>
      )}
    </section>
  // Return the gallery section; the lightbox only mounts while expanded
  );
}