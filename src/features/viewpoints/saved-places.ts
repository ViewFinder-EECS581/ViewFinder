/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/saved-places.ts
 * Description: Pure helpers for validating a list title and filtering saved place ids down to those in a given collection.
 * Inputs: rawTitle string for validation; placeIds string array and memberships rows with viewpoint_id.
 * Outputs: Returns a valid or invalid title result object; returns the filtered place id array in its original order.
 * Author: Audrey Facer
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-13
 */

// Block: maximum length of a list title, shared by the form inputs and the validator
export const COLLECTION_TITLE_LIMIT = 40;

// Block: result of title validation; either the trimmed title or a message to show the user
export type CollectionTitleResult =
  { valid: true; title: string } | { valid: false; message: string };

// Block: trims and checks a new or renamed list title, returning the clean title or an error
export function normalizeCollectionTitle(
  // Raw input from the form; it is checked after trimming so spaces-only titles are rejected
  rawTitle: string,
): CollectionTitleResult {
  // Trim spaces so a title of only whitespace counts as empty, and padding is never stored
  const title = rawTitle.trim();
  // Reject empty titles with a message asking the user to enter one
  if (!title) {
    return { valid: false, message: "Enter a title for this list." };
  }
  // Enforce the length limit on the trimmed title, matching the input maxLength
  if (title.length > COLLECTION_TITLE_LIMIT) {
    // Message quotes the limit constant, so the text stays correct if the limit changes
    return {
      valid: false,
      message: `List titles must be ${COLLECTION_TITLE_LIMIT} characters or fewer.`,
    };
  }
  // Valid title: return the trimmed text for saving
  return { valid: true, title };
}

// Block: keeps only the place ids that have a membership in the collection, preserving order
export function filterPlaceIdsByMembership(
  // Place ids in display order; the result keeps this order
  placeIds: string[],
  memberships: { viewpoint_id: string }[],
): string[] {
  // Set of viewpoint ids that appear in the memberships, for fast lookup in the filter
  const memberIds = new Set(
    memberships.map(({ viewpoint_id }) => viewpoint_id),
  );
  // Keep each saved id that is in the membership set, dropping the rest
  return placeIds.filter((id) => memberIds.has(id));
}
