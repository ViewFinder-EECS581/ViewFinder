"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { getThumbnailUrl } from "@/features/upload/media-paths";

type ViewpointThumbnailProps = {
  src: string;
  alt: string;
  className?: string;
};

export function ViewpointThumbnail(
  props: ViewpointThumbnailProps,
) {
  return <ThumbnailImage key={props.src} {...props} />;
}

function ThumbnailImage({
  src,
  alt,
  className,
}: ViewpointThumbnailProps) {
  const thumbnail = getThumbnailUrl(src);

  const [currentSrc, setCurrentSrc] = useState(
    thumbnail ?? src,
  );

  const [failed, setFailed] = useState(false);

  function handleError() {
    if (currentSrc !== src) {
      setCurrentSrc(src);
    } else {
      setFailed(true);
    }
  }

  if (failed || !src) {
    return (
      <div
        className={className}
        role="img"
        aria-label={`${alt} — photo unavailable`}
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
        <ImageOff size={24} aria-hidden="true" />
        <span>Photo unavailable</span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={currentSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={handleError}
    />
  );
}