/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/components/application-shell.tsx
 * Description: Layout frame for pages that puts a header with the brand and optional controls above the main content.
 * Inputs: brand (ReactNode), controls (optional ReactNode), children (ReactNode).
 * Outputs: Renders a header element and a main element containing the children.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation
 * Creation date: 2026-11-05
 */

import type { ReactNode } from "react";

// Block: props for the shell: brand slot, optional controls slot and the page children
type ApplicationShellProps = {
  brand: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
};

// Block: layout frame that puts brand and optional controls in a header above the page content
export function ApplicationShell({
  brand,
  controls,
  children,
}: ApplicationShellProps) {
  // Block: JSX tree with a header row and a main region that wraps the children
  return (
    // Outer container gets the shell class that sets the full page layout
    <div className="application-shell">
      {/* Header row holds the brand on the left and the optional controls */}
      <header className="application-header">
        {brand}
        {/* Only render the controls wrapper when the caller passed controls, avoiding an empty div */}
        {controls && (
          // Right side wrapper for controls, styled by the header controls class
          <div className="application-header-controls">{controls}</div>
        )}
      </header>
      {/* Main region holds the page content so screen readers get a landmark */}
      <main className="application-content">{children}</main>
    </div>
  );
}
