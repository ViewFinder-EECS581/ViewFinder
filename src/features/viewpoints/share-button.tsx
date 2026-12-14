/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/share-button.tsx
 * Description: Client-side share button for a viewpoint. It copies the viewpoint link, falls back to the Web Share sheet, and otherwise shows the link in a read-only field.
 * Inputs: Props viewpointId, viewpointName and optional variant ("icon" or "button"); the browser origin and the clipboard or share APIs.
 * Outputs: Renders the button, a live status message and a fallback panel with the URL; copies or shares the link on click and returns focus after the panel closes.
 * Author: Alice Mungamuri
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import {
  buildViewpointShareUrl,
  copyViewpointLink,
  getBrowserShareDeps,
} from "@/features/viewpoints/share-link";

// Block: props for the share control; variant picks the icon-only or the labeled button look
type ShareButtonProps = {
  viewpointId: string;
  viewpointName: string;
  variant?: "icon" | "button";
};

// Block: how long the status message stays visible before it clears itself, in milliseconds
const STATUS_TIMEOUT_MS = 4000;

// Block: share button that copies the viewpoint link and falls back to a read-only field on failure
export function ShareButton({
  viewpointId,
  viewpointName,
  variant = "button",
}: ShareButtonProps) {
  // Status text shown next to the button, such as Link copied; empty when there is nothing to show
  const [status, setStatus] = useState("");
  // URL for the read-only fallback field; empty unless automatic copying failed
  const [fallbackUrl, setFallbackUrl] = useState("");
  // True while a copy or share attempt runs, so the button is disabled and repeat clicks are ignored
  const [pending, setPending] = useState(false);
  // Ref to the trigger button so focus can return to it after the fallback panel closes
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Ref to the fallback input so its text can be selected for manual copying
  const inputRef = useRef<HTMLInputElement>(null);
  // Stable unique id that links the fallback label to its input for screen readers
  const inputId = useId();

  // Block: effect that clears the status message after a timeout and cancels the timer on change
  useEffect(() => {
    // No status shown, so there is no timer to start
    if (!status) return;
    // Schedules the status message to clear after STATUS_TIMEOUT_MS
    const timer = window.setTimeout(() => setStatus(""), STATUS_TIMEOUT_MS);
    // Cancels the pending timer when the status changes or the component unmounts
    return () => window.clearTimeout(timer);
  }, [status]);

  // Block: effect that focuses and selects the fallback URL when it appears, ready for copying
  useEffect(() => {
    // No fallback URL, so there is nothing to focus
    if (!fallbackUrl) return;
    // Puts keyboard focus in the fallback input
    inputRef.current?.focus();
    // Selects the whole URL so one copy command grabs the full link
    inputRef.current?.select();
  }, [fallbackUrl]);

  // Block: click handler that tries the clipboard, then the Web Share sheet, then the manual fallback
  async function share() {
    // Ignores clicks while a previous copy or share attempt is still running
    if (pending) return;
    // Marks the attempt as pending, which disables the button
    setPending(true);
    // Clears the previous status message before showing the new result
    setStatus("");
    // Hides any fallback panel left over from an earlier attempt
    setFallbackUrl("");
    // Builds the absolute share URL from the current site origin and this viewpoint id
    const url = buildViewpointShareUrl(window.location.origin, viewpointId);
    // Tries the clipboard, then the share sheet, and returns copied, shared or fallback
    const result = await copyViewpointLink(
      url,
      getBrowserShareDeps(),
      viewpointName,
    );
    // Shows the Link copied message when the clipboard write worked
    if (result === "copied") setStatus("Link copied");
    // Shows the manual copy field when neither the clipboard nor the share sheet worked
    else if (result === "fallback") setFallbackUrl(url);
    // Re-enables the button once the attempt finishes, whatever the outcome
    setPending(false);
  }

  // Block: closes the fallback panel and returns focus to the share button
  function closeFallback() {
    // Hides the fallback panel by clearing its URL
    setFallbackUrl("");
    // Moves focus back to the trigger so keyboard and screen reader users stay in place
    buttonRef.current?.focus();
  }

  // Block: render output, the button, the live status line and the optional fallback panel
  return (
    // Adds the variant class, which switches between the icon arrow and the text link styles
    <div className={`share-control share-control-${variant}`}>
      {/* Trigger button for the share action */}
      <button
        aria-label={`Share link to ${viewpointName}`}
        // Icon variant uses the round arrow class, the text variant uses the directions link class
        className={
          variant === "icon" ? "round-arrow share-arrow" : "directions-link"
        }
        // Disables the button while an attempt is pending so clicks cannot pile up
        disabled={pending}
        // Runs the share routine when the button is clicked
        onClick={share}
        // Keeps the ref so focus can come back here after the fallback closes
        ref={buttonRef}
        // Native tooltip that says what the button does on hover
        title="Copy link"
        type="button"
      >
        {/* Decorative share icon, hidden from assistive tech because the button has its own label */}
        <Share2 aria-hidden="true" size={16} />
        {/* Shows the text label only in the labeled variant; the icon variant stays icon only */}
        {variant === "button" && <span>Share</span>}
      </button>
      {/* Live status region, so screen readers announce the message when its text changes */}
      <span className="share-status" role="status">
        {/* Renders the current status text, empty when there is nothing to report */}
        {status}
      </span>
      {/* Shows the fallback panel only when automatic copying failed and a URL is set */}
      {fallbackUrl && (
        <div className="share-fallback">
          {/* Alert tells screen readers that automatic copying failed and the link needs manual copying */}
          <p role="alert">Couldn&apos;t copy automatically. Copy this link:</p>
          {/* Visually hidden label gives the read-only input an accessible name */}
          <label className="sr-only" htmlFor={inputId}>
            Copy this link
          </label>
          <div className="share-fallback-row">
            {/* Input that holds the link, so the person can copy it by hand */}
            <input
              id={inputId}
              // Selects the whole URL on focus, so tabbing in leaves it ready to copy
              onFocus={(event) => event.currentTarget.select()}
              // Read only, so the link can be copied but not accidentally edited
              readOnly
              // Ref lets the effect focus and select this input when the panel opens
              ref={inputRef}
              type="text"
              // Puts the fallback URL in the field
              value={fallbackUrl}
            />
            {/* Done button that closes the fallback panel */}
            <button
              className="share-fallback-done"
              // Closing the panel also returns focus to the main share button
              onClick={closeFallback}
              type="button"
            >
              Done
            </button>
          </div>
        </div>
      )}
    {/* Closes the wrapper that holds the button, the status line and the fallback panel */}
    </div>
  );
}
