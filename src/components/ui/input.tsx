/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/ui/input.tsx
 * Description: Shared text input that always carries the ui-input class and forwards every other native input prop.
 * Inputs: Native input attributes (type, name, placeholder, validation props) and an optional className.
 * Outputs: Renders an input element.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation
 * Creation date: 2026-11-05
 */

import type { InputHTMLAttributes } from "react";

// Block: props are native input attributes, so types, names and validation pass through
type InputProps = InputHTMLAttributes<HTMLInputElement>;

// Block: text input that always carries the ui-input class and forwards remaining props
export function Input({ className = "", ...props }: InputProps) {
  // Merges caller className with the base class, then spreads the rest onto the input element
  return <input className={`ui-input ${className}`.trim()} {...props} />;
}
