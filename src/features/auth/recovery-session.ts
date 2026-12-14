/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/auth/recovery-session.ts
 * Description: Checks whether the session's last sign in was a recovery link that was used within the last 15 minutes.
 * Inputs: amr (the authentication methods claim, may be any value) and an optional now time in seconds.
 * Outputs: Returns true when a recovery entry is recent enough, otherwise false.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-13
 */

// Block: true only when the amr claim lists a recovery sign in from the last 15 minutes
export function isRecentRecovery(amr: unknown, now = Date.now() / 1000): boolean {
  // Returns the boolean result of the array check
  return (
    // Guards that the amr claim is an array, since it can be missing on some sessions
    Array.isArray(amr) &&
    // True if any entry in the authentication methods list qualifies
    amr.some(
      // Optional chaining reads the method safely even when an entry is null
      (entry) =>
        // Only recovery entries count, so password and other sign in methods are ignored
        entry?.method === "recovery" &&
        // Checks the timestamp is a number so the subtraction below is valid
        typeof entry.timestamp === "number" &&
        // Recovery must be no older than 900 seconds, which is 15 minutes
        now - entry.timestamp <= 900,
    )
  );
}
