/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/ui/spinner.tsx
 * Description: Loading ring that announces its label to screen readers, available in three sizes.
 * Inputs: size (sm, md or lg, default md), label (default Loading), className.
 * Outputs: Renders a status span with an aria-label; the ring itself is visual only.
 * Author: Alice Mungamuri
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-22
 */

// Block: props for spinner size, the label announced to screen readers and extra classes
type SpinnerProps = {
  // Size variant key, looked up in the class map below
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
};

// "md" is the original 28px route spinner, so it needs no modifier class.
const sizeClasses = { sm: "spinner-sm", md: "", lg: "spinner-lg" };

// Block: animated loading ring that announces its label to assistive technology
export function Spinner({
  size = "md",
  label = "Loading",
  className = "",
// Default size and label mean a plain Spinner works with no props
}: SpinnerProps) {
  // Returns the status span; the ring is purely visual and styled by CSS
  return (
    // role="status" lets screen readers announce the label; the ring itself is decorative.
    <span
      // Combines base class, size class and caller class, trimming the empty pieces
      className={`route-state-spinner ${sizeClasses[size]} ${className}`.trim()}
      role="status"
      // aria-label carries the text that screen readers announce
      aria-label={label}
    // Empty span is the visual ring, styled entirely by CSS
    />
  );
}
