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

export type GalleryItem = {
  src: string;
  alt: string;
  isVideo: boolean;
  /** Smaller rendition for the thumbnail strip; defaults to src. */
  thumbnail?: string;
  onDelete?: () => void;
};

type MediaGalleryProps = {
  items: GalleryItem[];
  label: string;
  /** Pass both to control which item is showing from outside. */
  index?: number;
  onIndexChange?: (index: number) => void;
};

const SWIPE_DISTANCE = 40;

function GalleryMedia({ item }: { item: GalleryItem }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const className = loaded ? "detail-image loaded" : "detail-image";

  return (
    <>
      {!loaded && !failed && (
        <div className="detail-image-loading" role="status">
          Loading {item.isVideo ? "video" : "photo"}…
        </div>
      )}
      {failed ? (
        <div className="detail-image-error" role="alert">
          <MapPin size={22} aria-hidden="true" />
          <span>The media couldn&apos;t be loaded.</span>
        </div>
      ) : item.isVideo ? (
        <video
          aria-label={item.alt}
          className={className}
          controls
          playsInline
          preload="metadata"
          src={item.src}
          onLoadedData={() => setLoaded(true)}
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
          ref={(image) => {
            if (image?.complete && image.naturalWidth > 0) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </>
  );
}

export function MediaGallery({ items, label, index, onIndexChange }: MediaGalleryProps) {
  const [ownIndex, setOwnIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const swipeStart = useRef<number | null>(null);
  const swiped = useRef(false);

  const count = items.length;
  const current = Math.max(0, Math.min(index ?? ownIndex, count - 1));
  const item = items[current];
  const many = count > 1;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (expanded && dialog && !dialog.open) dialog.showModal();
  }, [expanded]);

  function show(next: number) {
    // Wraps around at both ends.
    const wrapped = (next + count) % count;
    setOwnIndex(wrapped);
    onIndexChange?.(wrapped);
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Leave the arrow keys to the video player for seeking.
    if (!many || event.target instanceof HTMLVideoElement) return;
    if (event.key === "ArrowLeft") show(current - 1);
    else if (event.key === "ArrowRight") show(current + 1);
    else return;
    event.preventDefault();
  }

  const swipeHandlers = {
    onPointerDown(event: PointerEvent) {
      swiped.current = false;
      swipeStart.current = event.clientX;
    },
    onPointerUp(event: PointerEvent) {
      if (!many || swipeStart.current === null) return;
      const distance = event.clientX - swipeStart.current;
      swipeStart.current = null;
      if (Math.abs(distance) < SWIPE_DISTANCE) return;
      swiped.current = true;
      show(current + (distance < 0 ? 1 : -1));
    },
  };

  if (!item) {
    return (
      <div className="detail-image-wrap">
        <div className="detail-image-error">No photos yet.</div>
      </div>
    );
  }

  const arrows = many && (
    <>
      <button
        aria-label="Previous photo"
        className={`${styles.arrow} ${styles.previous}`}
        onClick={() => show(current - 1)}
        type="button"
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <button
        aria-label="Next photo"
        className={`${styles.arrow} ${styles.next}`}
        onClick={() => show(current + 1)}
        type="button"
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
      <p className={styles.counter} aria-live="polite">
        {current + 1} / {count}
      </p>
    </>
  );

  const thumbnails = many && (
    <ul className={styles.thumbnails} aria-label="Choose a photo">
      {items.map((thumbnail, position) => (
        <li key={`${position}-${thumbnail.src}`}>
          <button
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
      aria-roledescription={many ? "carousel" : undefined}
      className={styles.gallery}
      onKeyDown={handleKeyDown}
    >
      <div className={styles.frame}>
        <div
          className={`detail-image-wrap ${styles.stage}`}
          onClick={() => {
            if (!item.isVideo && !swiped.current) setExpanded(true);
          }}
          {...swipeHandlers}
        >
          <GalleryMedia key={item.src} item={item} />
        </div>
        {arrows}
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
        {item.onDelete && (
          <button aria-label="Delete this photo" className="manage-photo-delete" onClick={item.onDelete} type="button">
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {thumbnails}

      {expanded && (
        <dialog
          aria-label={`${label}, full screen`}
          className={styles.lightbox}
          onClose={() => setExpanded(false)}
          ref={dialogRef}
        >
          <button
            aria-label="Close full screen"
            autoFocus
            className={styles.close}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            <X size={22} aria-hidden="true" />
          </button>
          <div className={styles.lightboxFrame}>
            <div className={styles.lightboxStage} {...swipeHandlers}>
              {item.isVideo ? (
                <video aria-label={item.alt} controls playsInline src={item.src} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img alt={item.alt} draggable={false} src={item.src} />
              )}
            </div>
            {arrows}
          </div>
          {thumbnails}
        </dialog>
      )}
    </section>
  );
}