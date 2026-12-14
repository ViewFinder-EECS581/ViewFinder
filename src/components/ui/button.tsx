/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/ui/button.tsx
 * Description: Shared primary button that adds the base UI classes to any caller className and forwards native props.
 * Inputs: Native button attributes (onClick, type, disabled, children) and an optional className.
 * Outputs: Renders a button element with the combined class string.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation
 * Creation date: 2026-11-05
 */

import type { ButtonHTMLAttributes } from "react";

// Block: props are plain native button attributes, so callers keep onClick, type and disabled
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

// Block: styled button that merges the caller className with the base UI classes
export function Button({ className = "", ...props }: ButtonProps) {
  // Returns the button element with the base classes applied to every instance
  return (
    <button
      // Joins base classes with the caller className and trims stray spaces when none is given
      className={`primary-button ui-button ${className}`.trim()}
      // Spreads remaining props last so caller attributes such as type and onClick reach the DOM
      {...props}
    />
  );
}
