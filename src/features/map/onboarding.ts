/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/onboarding.ts
 * Description: Stores and reads the first-visit onboarding dismissal, in localStorage with an in-memory fallback, and notifies React of changes.
 * Inputs: A storage object with getItem or setItem, plus browser storage and window events.
 * Outputs: Returns whether onboarding was dismissed, writes the dismissal, and subscribes listeners to changes.
 * Author: Zain Cheema
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-19
 */

// Block: localStorage key that records that the first-visit onboarding was dismissed.
export const ONBOARDING_STORAGE_KEY = "viewfinder:first-visit-onboarding";
// Name of the window event fired when the dismissal changes in this tab.
const ONBOARDING_CHANGE_EVENT = "viewfinder:onboarding-change";
// Fallback flag so the dismissal sticks for this tab even if storage cannot be read or written.
let onboardingDismissedInMemory = false;

// Block: reads storage and reports whether the user has already dismissed onboarding.
export function hasDismissedOnboarding(
  // Only getItem is needed, which keeps the function easy to test with a fake storage object.
  storage: Pick<Storage, "getItem">,
): boolean {
  // Compares the stored value with the exact string used for dismissal.
  return storage.getItem(ONBOARDING_STORAGE_KEY) === "dismissed";
}

// Block: records the dismissal in memory and in storage, then tells listeners in this tab.
export function rememberOnboardingDismissal(
  // Only setItem is needed for writing.
  storage: Pick<Storage, "setItem">,
): void {
  // Sets the in-memory flag first so the dismissal holds even if the write below throws.
  onboardingDismissedInMemory = true;
  // Attempts the storage write; the finally block still runs if it throws.
  try {
    // Persists the dismissal across visits.
    storage.setItem(ONBOARDING_STORAGE_KEY, "dismissed");
  // Runs whether or not the write worked, so listeners always hear about the change.
  } finally {
    // Skips the event when there is no window, such as during server rendering.
    if (typeof window !== "undefined") {
      // Fires the change event so components reading the flag update in this tab; storage events skip it.
      window.dispatchEvent(new Event(ONBOARDING_CHANGE_EVENT));
    }
  }
}

// Block: current dismissal state for React's external store hook, checking memory before storage.
export function getOnboardingDismissedSnapshot(): boolean {
  // A dismissal made in this tab wins without touching storage again.
  if (onboardingDismissedInMemory) return true;
  // Reading localStorage can throw in some privacy modes, so the read is guarded.
  try {
    // Falls back to the flag stored by an earlier visit.
    return hasDismissedOnboarding(window.localStorage);
  // If storage is blocked, treats onboarding as not dismissed so it still shows.
  } catch {
    return false;
  }
}

// Block: subscribes a listener to dismissal changes from other tabs and from this tab.
export function subscribeToOnboarding(
  // Callback React calls when the flag may have changed.
  onStoreChange: () => void,
): () => void {
  // Block: reacts to storage events for this flag's key only, ignoring unrelated keys.
  function handleStorage(event: StorageEvent) {
    // Filters out other localStorage keys so unrelated writes do not cause re-renders.
    if (event.key === ONBOARDING_STORAGE_KEY) onStoreChange();
  }

  // Listens for storage events, which the browser sends when another tab changes storage.
  window.addEventListener("storage", handleStorage);
  // Listens for the change event this tab fires when the dismissal is saved.
  window.addEventListener(ONBOARDING_CHANGE_EVENT, onStoreChange);
  // Returns a cleanup function that React calls on unmount.
  return () => {
    // Removes both listeners so nothing leaks after the component unmounts.
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(ONBOARDING_CHANGE_EVENT, onStoreChange);
  };
}
