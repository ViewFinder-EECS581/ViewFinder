/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/rich-text.tsx
 * Description: Sanitizes stored rich-text editor JSON against allow-lists of nodes and marks, then renders it as React markup and can extract plain text.
 * Inputs: Untrusted JSON value (unknown) passed to sanitizeRichTextJson, richTextText, or the RichText value prop.
 * Outputs: Returns a sanitized JSONContent doc or a plain-text string; RichText renders a styled div of HTML elements.
 * Author: Ibaad Khatib
 * Collaborators: Alice Mungamuri
 * Other sources: Claude Code (AI assistant), React documentation, Tiptap documentation
 * Creation date: 2026-11-19
 */

// No "use client": the sanitizers are shared with /api/viewpoints/validate,
// and a "use client" module's functions can't be called from a route handler.
// Only client components import RichText, so it still renders on the client.

import type { ReactNode } from "react";
import type { JSONContent } from "@tiptap/react";

// Block: allow-list of block node types the sanitizer keeps; any other node type is dropped
const SAFE_NODE_TYPES = new Set([
  "doc",
  "paragraph",
  "text",
  "bulletList",
  "orderedList",
  "listItem",
  "hardBreak",
  "heading",
  "blockquote",
  "codeBlock",
  "horizontalRule",
]);

// Block: allow-list of inline mark types; bold, italic, strike, code and link are the only ones kept
const SAFE_MARK_TYPES = new Set(["bold", "italic", "strike", "code", "link"]);

// Block: returns the href only if it is http, https or mailto, which blocks javascript: and similar
function safeHref(value: unknown): string | null {
  // Reject values that are not strings, such as numbers or nested objects from the stored JSON
  if (typeof value !== "string") return null;
  // Trim whitespace first so a padded link still matches the scheme check
  const href = value.trim();
  // Only http, https and mailto pass; anything else returns null and the link is dropped
  if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href)) return null;
  // Return the cleaned href for use in a link mark
  return href;
}

// Block: rebuilds stored rich-text JSON from scratch, keeping only safe nodes, marks and attributes
export function sanitizeRichTextJson(input: unknown): JSONContent {
  // Anything that is not an object becomes an empty one-paragraph document
  if (!input || typeof input !== "object") {
    // Fallback document: one empty paragraph, so the renderer always has something to show
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  // Cast the untrusted input to the editor JSON type after the shape check above
  const root = input as JSONContent;
  // Block: rebuilds one node recursively; returns null for unknown or malformed nodes
  function sanitizeNode(node: JSONContent): JSONContent | null {
    // Reject unknown or malformed nodes; only allow-listed types survive
    if (!node || typeof node !== "object" || !SAFE_NODE_TYPES.has(node.type ?? "")) {
      return null;
    }
    // Text nodes are handled separately because they carry the visible text and the marks
    if (node.type === "text") {
      // Skip text nodes whose text is not a string, since there is nothing to show
      if (typeof node.text !== "string") return null;
      // Marks are rebuilt from scratch so unsafe or unknown ones never reach the output
      const marks: Array<{ type: string; attrs?: Record<string, unknown> }> = [];
      // Check each mark on this text node in turn
      for (const mark of node.marks ?? []) {
        // Drop marks outside the allow-list, such as underline or any custom mark
        if (!SAFE_MARK_TYPES.has(mark.type ?? "")) continue;
        // Links get their href validated and their target and rel forced to safe values
        if (mark.type === "link") {
          // Validate the link URL; an unsafe URL produces no link mark at all
          const href = safeHref(mark.attrs?.href);
          // Only keep the link mark when the URL passed validation
          if (href) {
            // Rebuild the link with target and rel fixed, so stored values cannot change them
            marks.push({
              type: "link",
              attrs: { href, target: "_blank", rel: "noopener noreferrer" },
            });
          }
        // Other allow-listed marks such as bold are copied with only their type
        } else if (mark.type) {
          marks.push({ type: mark.type });
        }
      }
      // Keep the marks only if some survived; otherwise return plain text
      return marks?.length ? { type: "text", text: node.text, marks } : { type: "text", text: node.text };
    }

    // Recurse into children, dropping any that fail sanitizing; no children means undefined
    const content = Array.isArray(node.content)
      ? node.content.map(sanitizeNode).filter((child): child is JSONContent => child !== null)
      : undefined;
    // Collect only the attributes this renderer uses; everything else in the stored JSON is discarded
    const attrs: Record<string, unknown> = {};
    // Headings keep their level only when it is a number from 1 to 6
    if (node.type === "heading") {
      // Level read from stored JSON; the range check blocks values outside h1 to h6
      const level = Number(node.attrs?.level);
      if (level >= 1 && level <= 6) attrs.level = level;
    }
    // Ordered lists keep their start number only when it is a whole number
    if (node.type === "orderedList") {
      // Start number read from stored JSON before the integer check
      const start = Number(node.attrs?.start);
      if (Number.isInteger(start)) attrs.start = start;
    }
    // Return the rebuilt node, adding content and attrs only when they are non-empty
    return {
      type: node.type,
      ...(content?.length ? { content } : {}),
      ...(Object.keys(attrs).length ? { attrs } : {}),
    };
  }

  // Rebuild the top-level blocks; anything other than a doc root produces no content
  const content = root.type === "doc" && Array.isArray(root.content)
    ? root.content.map(sanitizeNode).filter((child): child is JSONContent => child !== null)
    : [];

  // Return the cleaned doc, or the one-paragraph fallback when nothing survived
  return content.length
    ? { type: "doc", content }
    : { type: "doc", content: [{ type: "paragraph" }] };
}

// Block: plain-text version of a rich-text value, for previews and search, with no formatting
export function richTextText(input: unknown): string {
  // Sanitize first so the extracted text never includes unsafe content
  const doc = sanitizeRichTextJson(input);
  // Text fragments collected in order, joined into one string at the end
  const pieces: string[] = [];
  // Block: walks the tree depth-first, appending text and a newline for each hard break
  function collect(node: JSONContent) {
    // Add the text of a text node; a missing value falls back to an empty string
    if (node.type === "text") pieces.push(node.text ?? "");
    // A hard break becomes a newline in the plain text output
    if (node.type === "hardBreak") pieces.push("\n");
    // Recurse into child nodes so nested text is collected too
    node.content?.forEach(collect);
  }
  // Start the walk at the top-level blocks of the sanitized document
  doc.content?.forEach(collect);
  // Join the fragments and trim surrounding whitespace before returning
  return pieces.join("").trim();
}

// Block: component that renders a sanitized rich-text value as React elements in a styled div
export function RichText({ value }: { value: unknown }) {
  // Sanitize the stored value before rendering, so only allow-listed content reaches the DOM
  const doc = sanitizeRichTextJson(value);

  // Block: turns one inline node (text with its marks, or a hard break) into React elements
  function renderInline(node: JSONContent, key: string): ReactNode {
    // Text nodes are the only inline nodes that carry visible text
    if (node.type === "text") {
      // Start with the raw text, then wrap it in each mark element in turn
      let result: ReactNode = node.text ?? "";
      // Wrap the current element in each mark, so stacked marks nest inside one another
      for (const mark of node.marks ?? []) {
        // Bold, italic, strike and code marks each wrap the text in their matching HTML tag
        if (mark.type === "bold") result = <strong>{result}</strong>;
        if (mark.type === "italic") result = <em>{result}</em>;
        if (mark.type === "strike") result = <s>{result}</s>;
        if (mark.type === "code") result = <code>{result}</code>;
        // Links render only when the href passes the same scheme check used by the sanitizer
        if (mark.type === "link") {
          const href = safeHref(mark.attrs?.href);
          // External links open in a new tab with noopener noreferrer to block tab-nabbing
          if (href) result = <a href={href} target="_blank" rel="noopener noreferrer">{result}</a>;
        }
      }
      // Wrap the finished text in a span keyed by position so React keeps list items stable
      return <span key={key}>{result}</span>;
    }
    // Hard breaks render as line breaks
    if (node.type === "hardBreak") return <br key={key} />;
    // Any other inline node type renders nothing
    return null;
  }

  // Block: renders one block node and recurses into its children to build nested lists and quotes
  function renderNode(node: JSONContent, key: string): ReactNode {
    // Children are rendered inline for text and hard breaks, and as blocks for everything else
    const children = node.content?.map((child, index) =>
      // Choose the inline or block renderer for each child node
      child.type === "text" || child.type === "hardBreak"
        ? renderInline(child, `${key}-${index}`)
        : renderNode(child, `${key}-${index}`),
    // Each child key combines the parent key and index so React can track it across renders
    );
    // Paragraph element for paragraph nodes
    if (node.type === "paragraph") return <p key={key}>{children}</p>;
    // Unordered list for bulletList nodes
    if (node.type === "bulletList") return <ul key={key}>{children}</ul>;
    // Ordered list; start comes from the stored attribute and defaults to 1 when missing or zero
    if (node.type === "orderedList") return <ol key={key} start={Number(node.attrs?.start) || 1}>{children}</ol>;
    // List item element for each item inside a list
    if (node.type === "listItem") return <li key={key}>{children}</li>;
    // Heading nodes render as h1 to h6; the level is clamped to that range below
    if (node.type === "heading") {
      // Clamp the level to 1-6; a missing or invalid level falls back to h2
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 2));
      // Build the tag name from the level, cast so TypeScript accepts it as an intrinsic element
      const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      // Heading element containing the rendered children
      return <Tag key={key}>{children}</Tag>;
    }
    // Blockquote element for quoted text
    if (node.type === "blockquote") return <blockquote key={key}>{children}</blockquote>;
    // Code block renders as pre with a code element inside, keeping whitespace and monospace
    if (node.type === "codeBlock") return <pre key={key}><code>{children}</code></pre>;
    // Horizontal rule renders as a separator line
    if (node.type === "horizontalRule") return <hr key={key} />;
    // The top-level doc node returns its children without an extra wrapper element
    if (node.type === "doc") return <>{children}</>;
    // Unknown block types render nothing, matching the sanitizer allow-list
    return null;
  }

  // Shared rich-text wrapper; each top-level block renders with its index as its React key
  return <div className="detail-rich-text">{doc.content?.map((node, index) => renderNode(node, String(index)))}</div>;
}
