"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import {
  buildViewpointShareUrl,
  copyViewpointLink,
  getBrowserShareDeps,
} from "@/features/viewpoints/share-link";

type ShareButtonProps = {
  viewpointId: string;
  viewpointName: string;
  variant?: "icon" | "button";
};

const STATUS_TIMEOUT_MS = 4000;

export function ShareButton({
  viewpointId,
  viewpointName,
  variant = "button",
}: ShareButtonProps) {
  const [status, setStatus] = useState("");
  const [fallbackUrl, setFallbackUrl] = useState("");
  const [pending, setPending] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), STATUS_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!fallbackUrl) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [fallbackUrl]);

  async function share() {
    if (pending) return;
    setPending(true);
    setStatus("");
    setFallbackUrl("");
    const url = buildViewpointShareUrl(window.location.origin, viewpointId);
    const result = await copyViewpointLink(
      url,
      getBrowserShareDeps(),
      viewpointName,
    );
    if (result === "copied") setStatus("Link copied");
    else if (result === "fallback") setFallbackUrl(url);
    setPending(false);
  }

  function closeFallback() {
    setFallbackUrl("");
    buttonRef.current?.focus();
  }

  return (
    <div className={`share-control share-control-${variant}`}>
      <button
        aria-label={`Share link to ${viewpointName}`}
        className={
          variant === "icon" ? "round-arrow share-arrow" : "directions-link"
        }
        disabled={pending}
        onClick={share}
        ref={buttonRef}
        title="Copy link"
        type="button"
      >
        <Share2 aria-hidden="true" size={16} />
        {variant === "button" && <span>Share</span>}
      </button>
      <span className="share-status" role="status">
        {status}
      </span>
      {fallbackUrl && (
        <div className="share-fallback">
          <p role="alert">Couldn&apos;t copy automatically. Copy this link:</p>
          <label className="sr-only" htmlFor={inputId}>
            Copy this link
          </label>
          <div className="share-fallback-row">
            <input
              id={inputId}
              onFocus={(event) => event.currentTarget.select()}
              readOnly
              ref={inputRef}
              type="text"
              value={fallbackUrl}
            />
            <button
              className="share-fallback-done"
              onClick={closeFallback}
              type="button"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
