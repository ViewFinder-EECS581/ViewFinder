/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/ui/inline-error.tsx
 * Description: Inline error message with role alert and an optional retry button, styled like form errors.
 * Inputs: message (string), onRetry (optional function), retryLabel (default Try again), className.
 * Outputs: Renders an alert div; clicking the retry button calls onRetry.
 * Author: Alice Mungamuri
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-22
 */

// Block: props for an inline error message with an optional retry button
type InlineErrorProps = {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

// Block: alert style error message that offers a retry only when the caller passes a handler
export function InlineError({
  message,
  onRetry,
  retryLabel = "Try again",
  className = "",
}: InlineErrorProps) {
  // Returns the alert markup; the comment above it explains the shared error colors
  return (
    // Reuses .form-error colors so inline and form errors look identical.
    // role="alert" announces immediately; don't also put role="alert" on a parent or it is read twice.
    // Root div applies the form-error styling plus any caller class
    <div className={`form-error inline-error ${className}`.trim()} role="alert">
      {/* Message text sits in its own paragraph */}
      <p>{message}</p>
      {/* Retry button only renders when the caller passes an onRetry handler */}
      {onRetry && (
        // Button is type button so clicking it never submits a surrounding form
        <button type="button" onClick={onRetry}>
          {/* Label is Try again by default but callers can change it */}
          {retryLabel}
        </button>
      )}
    </div>
  );
}
