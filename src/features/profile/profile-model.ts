/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/profile/profile-model.ts
 * Description: Profile helpers: a UUID shape check for profile ids, the input type, and validation rules for name, avatar URL and bio.
 * Inputs: A profile slug string for isProfileId; a ProfileInput object (display_name, avatar_url, bio) for validateProfile.
 * Outputs: isProfileId returns a boolean; validateProfile returns a map of field names to error messages (empty when valid).
 * Author: Zain Cheema
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-08
 */

// Block: checks whether a string has the shape of a UUID, used to validate profile ids
export function isProfileId(slug: string): boolean {
  // Matches the 8-4-4-4-12 hex layout of a UUID, ignoring letter case
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
}

// Block: shape of the editable profile fields as submitted by the form
export type ProfileInput = { display_name: string; avatar_url: string; bio: string };

// Block: validates the three fields and returns one message for each field that fails
export function validateProfile({ display_name, avatar_url, bio }: ProfileInput) {
  // Collects one message per failing field; an empty object means the input is valid
  const errors: Partial<Record<keyof ProfileInput, string>> = {};
  // Display name must be 1 to 100 characters; the caller has already trimmed it
  if (display_name.length < 1 || display_name.length > 100) {
    errors.display_name = "Display name must be 1 to 100 characters.";
  }
  // Avatar is optional, but when given it must be an https URL of at most 500 characters
  if (avatar_url && (!URL.canParse(avatar_url) || !avatar_url.startsWith("https://") || avatar_url.length > 500)) {
    errors.avatar_url = "Avatar URL must be an https:// link of at most 500 characters.";
  }
  // Bio is capped at 500 characters; an empty bio always passes
  if (bio.length > 500) errors.bio = "Bio must be at most 500 characters.";
  // Hand back the map of field messages to the caller
  return errors;
}
