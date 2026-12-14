/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/ui/empty-state.tsx
 * Description: Centered placeholder for empty or not-found states, showing an icon, a title, optional text and an optional action.
 * Inputs: icon (LucideIcon), title, optional description, action (ReactNode), titleAs (h1 or h2, default h2), className.
 * Outputs: Renders a div containing the icon, a heading at the chosen level, an optional paragraph and the action.
 * Author: Alice Mungamuri
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation, Lucide icons documentation
 * Creation date: 2026-11-22
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// Block: props for a centered placeholder with an icon, title, optional text and optional action
type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description?: string;
  // Pass a <Link> or <button> styled by the caller, so EmptyState stays layout-only.
  action?: ReactNode;
  // Full-page states (e.g. 404) need the h1; inline empty lists inside a page should stay h2.
  titleAs?: "h1" | "h2";
  className?: string;
};

// Block: renders an icon, a heading and optional description and action; layout only
export function EmptyState({
  // Renames the icon prop to a capitalized component so it can be used as a JSX tag
  icon: Icon,
  title,
  description,
  action,
  // Heading level defaults to h2 so inline lists do not break the page heading order
  titleAs: Title = "h2",
  className = "",
}: EmptyStateProps) {
  return (
    // Container with the base empty-state class and any caller class appended
    <div className={`empty-state ${className}`.trim()}>
      {/* Icon is decorative; the title carries the meaning. */}
      {/* Sets the icon size and hides it from assistive tech, since the title carries the meaning */}
      <Icon className="empty-state-icon" size={28} aria-hidden="true" />
      {/* Renders the title using the chosen heading level */}
      <Title>{title}</Title>
      {/* Description paragraph only renders when text is provided */}
      {description && <p>{description}</p>}
      {/* Caller supplied action, such as a link or button, is rendered last */}
      {action}
    </div>
  );
}
