/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/discovery-map.tsx
 * Description: Client-side discovery page for Lawrence, Kansas viewpoints: map, search, category filters, Near Me, places list, selected place card, and manual pin submission.
 * Inputs: Viewpoints fetched from Supabase, the shared auth session, browser geolocation permission and position, the localStorage onboarding flag, and the router. None besides these.
 * Outputs: Renders the map page (welcome modal, top bar, map layers, filter popover, Near Me panel, places list, summary card). Posts photos to /api/upload and viewpoints to /api/viewpoints, navigates to viewpoint pages, and signs out.
 * Author: Aiman Boullaouz
 * Collaborators: Ibaad Khatib, Zain Cheema, Audrey Facer, Alice Mungamuri, Heidi Schieb, Lily Tran, Aayush Gajakas
 * Other sources: Claude Code (AI assistant), GitHub Copilot, Next.js documentation, React documentation, Supabase documentation, MapLibre GL JS and react-map-gl documentation, Lucide icons documentation
 * Creation date: 2026-11-05
 */

"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  Layer,
  Marker,
  NavigationControl,
  Source,
  type MapRef,
} from "react-map-gl/maplibre";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bookmark,
  Compass,
  Crosshair,
  ListFilter,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Menu,
  Navigation,
  Pencil,
  Satellite,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { Viewpoint } from "@/lib/mock-viewpoints";
import {
  fetchSubmittedViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { EmptyState } from "@/components/ui/empty-state";
import { InlineError } from "@/components/ui/inline-error";
import { ViewpointThumbnail } from "@/features/viewpoints/viewpoint-thumbnail";
import {
  BaseMap,
  SATELLITE_SOURCE_ID,
  type Basemap,
  type MapErrorEvent,
} from "@/features/map/base-map";
import { getDirectionsUrl } from "@/features/viewpoints/directions";
import { ShareButton } from "@/features/viewpoints/share-button";
import { formatCoordinates } from "@/features/viewpoints/detail-model";
import {
  categoriesForValues,
  categoryGroups,
  type CategoryValue,
} from "@/lib/categories";
import {
  PHOTO_ACCEPT,
  getFriendlyUploadError,
} from "@/features/upload/upload-service";
import { DuplicateNotice } from "@/features/upload/duplicate-notice";
import type { ExistingViewpoint } from "@/features/upload/find-existing-viewpoint";
import {
  getOnboardingDismissedSnapshot,
  rememberOnboardingDismissal,
  subscribeToOnboarding,
} from "@/features/map/onboarding";
import { filterViewpointsByCategories } from "@/features/map/category-filter";
import {
  distanceInMiles,
  findNearby,
  formatMiles,
  RADIUS_DEFAULT_MILES,
  type Coordinates,
} from "@/features/map/near-me";
import { NearMePanel } from "@/features/map/near-me-panel";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { buildViewpointGeoJson } from "@/features/map/clustering";

import { sortViewpoints, type ViewpointSort } from "./sort-viewpoints";

// Block: Default map camera for Lawrence, Kansas, used on first load and by the return button.
const initialMapView = {
  longitude: -95.2359095,
  latitude: 38.9497772,
  zoom: 14.4,
  pitch: 55,
  bearing: -18,
};

// Block: No-op subscribe for useSyncExternalStore; the value never changes, it only marks client renders.
const emptySubscribe = () => () => {};

// Block: Formats a place's rating for display, showing a placeholder when it has no reviews.
function formatRating(viewpoint: Viewpoint) {
  // Only show an average when there is at least one review; otherwise show the no-ratings placeholder.
  return viewpoint.reviewCount && viewpoint.averageRating !== undefined
    // Format the average to one decimal place with the review count in parentheses.
    ? `${viewpoint.averageRating.toFixed(1)} (${viewpoint.reviewCount})`
    : "No ratings yet";
}

// Block: Main discovery page component. Owns the map, search, filters, Near Me, pin, and card state.
export function DiscoveryMap() {
  // Ref to the MapLibre instance so handlers can call flyTo and query rendered features directly.
  const mapRef = useRef<MapRef>(null);
  // Next.js router, used to open a viewpoint's page after a manual pin is saved.
  const router = useRouter();
  // Auth session from the shared hook; drives the sign-in, sign-out, and admin controls.
  const auth = useAuthSession();
  // Currently selected viewpoint whose summary card is shown.
  const [selected, setSelected] = useState<Viewpoint | null>(null);
  // Pin the user dropped with a right click; kept apart from the saved viewpoints.
  const [manualPin, setManualPin] = useState<Viewpoint | null>(null);
  // Whether the summary card shows the manual pin form instead of the place details.
  const [manualPinEditing, setManualPinEditing] = useState(false);
  // Photo file chosen for a manual pin; a pin cannot be submitted without one.
  const [manualPinPhoto, setManualPinPhoto] = useState<File | null>(null);
  // True while the upload and save requests are in flight; locks the form.
  const [manualPinSubmitting, setManualPinSubmitting] = useState(false);
  // Error text shown in the manual pin form when submission fails.
  const [manualPinError, setManualPinError] = useState("");
  // Existing viewpoint that matches the pin's photo, if the server reports a duplicate.
  const [manualPinDuplicate, setManualPinDuplicate] =
    useState<ExistingViewpoint | null>(null);
  // Text typed in the search box; filters places by name, area, and note.
  const [search, setSearch] = useState("");
  // Whether the mobile places list drawer is open.
  const [listOpen, setListOpen] = useState(false);
  // Sort order for the places list; newest first by default.
  const [sort, setSort] = useState<ViewpointSort>("newest");
  // Whether the Filters popover is open.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Category values the user has checked; a place must match all of them to show.
  const [selectedCategories, setSelectedCategories] = useState<CategoryValue[]>(
    [],
  );
  // Null until the first fetch finishes, then the array of viewpoints from Supabase.
  const [submittedViewpoints, setSubmittedViewpoints] = useState<
    SubmittedViewpoint[] | null
  >(null);
  // Set when the viewpoint fetch fails, so the list shows an error with a retry button.
  const [viewpointLoadFailed, setViewpointLoadFailed] = useState(false);
  // Counter bumped by Retry to re-run the fetch effect.
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Message shown when sign-out fails.
  const [signOutError, setSignOutError] = useState("");
  // Block: Viewpoints list derived from fetched data; empty until the fetch resolves.
  const viewpoints = useMemo(
    () => submittedViewpoints ?? [],
    [submittedViewpoints],
  );
  // Browser position, used for distance text when Near Me has no origin of its own.
  const [userPosition, setUserPosition] = useState<Coordinates | null>(null);
  // Whether the Near Me panel is open.
  const [nearMeOpen, setNearMeOpen] = useState(false);
  // Center point of the Near Me search; null when Near Me is not active.
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  // Radius in miles for Near Me, starting at the shared default.
  const [radius, setRadius] = useState(RADIUS_DEFAULT_MILES);
  // Current basemap, either street or satellite.
  const [basemap, setBasemap] = useState<Basemap>("street");
  // Status text shown when satellite tiles fail and the map falls back to street.
  const [basemapNotice, setBasemapNotice] = useState("");
  // One fallback per satellite attempt: every failed tile fires its own error.
  const satelliteFallbackHandledRef = useRef(false);
  // Whether the welcome guide was dismissed, read from localStorage and kept in sync across tabs.
  const onboardingDismissed = useSyncExternalStore(
    subscribeToOnboarding,
    getOnboardingDismissedSnapshot,
    () => true,
  );
  // The welcome modal shows whenever the guide has not been dismissed.
  const onboardingOpen = !onboardingDismissed;
  // Focus target for the close button when the welcome modal opens.
  const onboardingCloseRef = useRef<HTMLButtonElement>(null);
  // Ref to the modal backdrop, used to find sibling elements to make inert.
  const onboardingBackdropRef = useRef<HTMLDivElement>(null);
  // Ref to the search input, the fallback focus target after the modal closes.
  const searchRef = useRef<HTMLInputElement>(null);
  // Ref to the mobile places-list toggle, so focus can return to it after the list closes.
  const listToggleRef = useRef<HTMLButtonElement>(null);

  // Block: Effect that loads submitted viewpoints and runs again on each Retry.
  useEffect(() => {
    // Flag so a late response is ignored after unmount or after a newer load started.
    let active = true;
    // Fetch viewpoints from Supabase through the shared store.
    fetchSubmittedViewpoints()
      // Store the result only if this effect run is still active.
      .then((submitted) => {
        // Ignore a stale response; only the current effect run may update state.
        if (active) setSubmittedViewpoints(submitted);
      })
      .catch((error: unknown) => {
        // Log the failure for developers; the UI shows the retry message instead.
        console.error(error);
        // Flag the failure so the list shows the error instead of loading forever.
        if (active) setViewpointLoadFailed(true);
      });
    // Cleanup marks this run inactive so its late response cannot overwrite newer state.
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  // Block: Effect that reads the browser position silently, only if location was already granted.
  useEffect(() => {
    // Query location permission without prompting the user; optional chaining covers older browsers.
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        // Only read the position if the user already granted permission; never prompt from here.
        if (status.state !== "granted") return;
        // Read the current position once; the result feeds the distance calculations.
        navigator.geolocation.getCurrentPosition(({ coords }) =>
          // Keep only latitude and longitude, dropping accuracy and other fields this page does not use.
          setUserPosition({
            latitude: coords.latitude,
            longitude: coords.longitude,
          }),
        );
      })
      // Permission query failures are ignored; the page works fine without location.
      .catch(() => {});
  }, []);

  // Block: Callback that remembers the welcome guide dismissal in localStorage.
  const dismissOnboarding = useCallback(() => {
    try {
      // Persist the dismissal so the guide stays closed on later visits.
      rememberOnboardingDismissal(window.localStorage);
    } catch {
      // The modal can still be dismissed when storage is unavailable.
    }
  }, []);

  // Block: Effect for an open welcome modal. Makes the page inert, moves focus in, closes on Escape.
  useEffect(() => {
    // Do nothing while the guide is closed.
    if (!onboardingOpen) return;

    // Remember what had focus so it can be restored when the modal closes.
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // Capture the search input as the restore target if nothing else had focus.
    const search = searchRef.current;
    // Capture the backdrop so it can be excluded from the set of inert elements.
    const backdrop = onboardingBackdropRef.current;
    // Collect the sibling elements of the backdrop, which is the page content behind the modal.
    const background = [...(backdrop?.parentElement?.children ?? [])].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== backdrop,
    );
    // Make background content inert so keyboard and screen reader users stay inside the modal.
    background.forEach((el) => {
      el.inert = true;
    });
    // Move focus into the modal on open.
    onboardingCloseRef.current?.focus();
    // Escape handler closes the guide the same way as the close button.
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") dismissOnboarding();
    }
    // Listen on window so Escape works wherever focus currently is.
    window.addEventListener("keydown", handleEscape);
    // Cleanup removes the Escape listener and restores the background content.
    return () => {
      window.removeEventListener("keydown", handleEscape);
      // Undo inert on the background elements when the modal closes.
      background.forEach((el) => {
        el.inert = false;
      });
      // Return focus to the element that had it before, or to the search box if that element is gone.
      (previouslyFocused && previouslyFocused !== document.body
        ? previouslyFocused
        : search
      )?.focus();
    };
  }, [dismissOnboarding, onboardingOpen]);

  // Block: Filter pipeline. Category filter first, then text search, then Near Me radius, then sort.
  const categoryFilteredViewpoints = useMemo(
    // Keep only viewpoints that match every selected category.
    () => filterViewpointsByCategories(viewpoints, selectedCategories),
    [selectedCategories, viewpoints],
  );
  // Search and any attribute filters belong here, before the radius is applied.
  // Block: Text search across name, area, and note. Case-insensitive and ignores surrounding spaces.
  const filteredViewpoints = useMemo(() => {
    // Normalize the query once: trim and lowercase, so the match is case-insensitive.
    const query = search.trim().toLowerCase();
    return categoryFilteredViewpoints.filter(
      (viewpoint) =>
        // An empty query keeps every place.
        !query ||
        // Match against the combined name, area, and note text of each place.
        `${viewpoint.name} ${viewpoint.area} ${viewpoint.note}`.toLowerCase().includes(query),
    );
  }, [categoryFilteredViewpoints, search]);
  // Block: Add or remove one category from the selected set.
  function toggleCategory(category: CategoryValue) {
    // Functional update reads the latest selection, so quick clicks do not drop each other.
    setSelectedCategories((current) =>
      // Remove the category if it is already selected, otherwise add it.
      current.includes(category)
        ? current.filter((selectedCategory) => selectedCategory !== category)
        : [...current, category],
    );
  }
  // Block: Places inside the Near Me radius, or null when Near Me is not active.
  const nearbyViewpoints = useMemo(
    // Narrow the filtered places to those within the radius of the origin.
    () => (origin ? findNearby(filteredViewpoints, origin, radius) : null),
    [filteredViewpoints, origin, radius],
  );
  // Distance sort needs an origin; fall back to newest when Near Me is off.
  const effectiveSort = sort === "distance" && !origin ? "newest" : sort;
  // Block: Final list for the panel and the list rows: Near Me results or filtered places, sorted.
  const visibleViewpoints = useMemo<(Viewpoint & { distanceMiles?: number })[]>(
    // Sort whichever set applies: Near Me results when active, otherwise the filtered places.
    () => sortViewpoints(nearbyViewpoints ?? filteredViewpoints, effectiveSort),
    [nearbyViewpoints, filteredViewpoints, effectiveSort],
  );
  // While Near Me is active, the map shows exactly what the list shows.
  const mapViewpoints = nearbyViewpoints ?? filteredViewpoints;
  // Never leave the card on a place that Near Me has excluded.
  const activeSelection: Viewpoint | undefined =
    // Prefer the manual pin when it is the selected one, otherwise look up the selected place.
    (manualPin && manualPin.id === selected?.id ? manualPin : undefined) ??
    visibleViewpoints.find((viewpoint) => viewpoint.id === selected?.id);
  // Origin for distance text: the Near Me point if set, otherwise the user's own position.
  const distanceOrigin = origin ?? userPosition;

  // Block: Hydration-safe client flag. False during server render, true once mounted in the browser.
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  // Block: Directions link. The maps URL on the client, or a fixed Google URL during server render.
  const directionsHref = !activeSelection
    // No selection means no directions link.
    ? ""
    // Use the platform-aware helper only after mount, so server and client HTML match.
    : isClient
      ? getDirectionsUrl(activeSelection.latitude, activeSelection.longitude)
      // Server-safe fallback: Google Maps driving directions to the same coordinates.
      : `https://www.google.com/maps/dir/?api=1&destination=${activeSelection.latitude}%2C${activeSelection.longitude}&travelmode=driving`;

  // Block: GeoJSON for the map source, rebuilt when the visible places or the selected id changes.
  const viewpointGeoJson = useMemo(
    () => buildViewpointGeoJson(mapViewpoints, activeSelection?.id),
    [activeSelection?.id, mapViewpoints],
  );
  // Block: Name for the profile chip, taken from account metadata with fallbacks.
  const metadataName =
    // Read the display name stored in the account metadata, only when signed in.
    auth.status === "signed-in" ? auth.user.user_metadata.display_name : null;
  const profileName =
    // Use the display name only if it is a non-blank string after trimming.
    typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim()
      // Fall back to the email when signed in without a name; show Sign in when signed out.
      : auth.status === "signed-in"
        ? (auth.user.email ?? "Account")
        : "Sign in";

  // Block: Toggle Near Me. Closes the other popovers so only one panel is open at a time.
  function toggleNearMe() {
    // Close Filters so the two popovers never overlap.
    setFiltersOpen(false);
    // Close the places list too, so Near Me is not hidden behind it on phones.
    setListOpen(false);
    // Flip the Near Me panel open state.
    setNearMeOpen((open) => !open);
  }

  // Block: Apply a Near Me search. Sets the origin, switches to distance sort, and flies the map there.
  function searchNearMe(next: Coordinates) {
    // Store the new origin; the radius and distance text are measured from this point.
    setOrigin(next);
    // Switch to distance sort, since the list now has a meaningful origin.
    setSort("distance");
    // Fly to the origin zoomed out and flat, so the whole radius is visible.
    mapRef.current?.flyTo({
      center: [next.longitude, next.latitude],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      duration: 900,
    });
  }

  // Block: Close the mobile list. Moves focus to its toggle so keyboard focus is not lost.
  function closeList() {
    // On mobile the panel hides; move focus to the visible toggle.
    if (listOpen && listToggleRef.current?.offsetParent) {
      listToggleRef.current.focus();
    }
    // Hide the list drawer.
    setListOpen(false);
  }

  // Block: Select a place. Stores it, flies the map to it, then closes the list on phones.
  function selectViewpoint(viewpoint: Viewpoint) {
    // Mark this place as selected so its card and map marker update.
    setSelected(viewpoint);
    // Animate the map to the place at a close, angled zoom.
    mapRef.current?.flyTo({
      center: [viewpoint.longitude, viewpoint.latitude],
      zoom: 14.5,
      pitch: 55,
      bearing: -18,
      duration: 900,
    });
    // Close the mobile list so the selected card is visible.
    closeList();
  }

  // Block: Create a manual pin at a map position from a right click and open its form.
  function placeManualPin(longitude: number, latitude: number) {
    const pin: Viewpoint = {
      // Build a blank pin with a unique id derived from the current time.
      id: `manual-${Date.now()}`,
      name: "",
      // Placeholder area label until the user names the pin.
      area: "Manually placed pin",
      latitude,
      longitude,
      note: "",
      image: "",
      categories: [],
    };
    // Store the new pin as the one manual pin.
    setManualPin(pin);
    // Clear any photo left over from a previous pin attempt.
    setManualPinPhoto(null);
    // Clear any error left over from a previous attempt.
    setManualPinError("");
    // Clear any duplicate notice left over from a previous attempt.
    setManualPinDuplicate(null);
    // Not submitting yet.
    setManualPinSubmitting(false);
    // Open the pin form in editing mode.
    setManualPinEditing(true);
    // Make the new pin the selected place so its card opens.
    setSelected(pin);
    // Close the list so the form is not hidden behind it.
    setListOpen(false);
    // Close Filters so the form has the screen.
    setFiltersOpen(false);
    // Close Near Me for the same reason.
    setNearMeOpen(false);
  }

  // Block: Submit a manual pin. Uploads the photo, saves the viewpoint, then opens its page.
  async function submitManualPin(event: FormEvent<HTMLFormElement>) {
    // Stop the browser form post; submission is handled in JavaScript.
    event.preventDefault();
    // A photo is required before anything is sent.
    if (!manualPin || !manualPinPhoto) {
      // Show a message asking for a photo instead of sending anything.
      setManualPinError("Choose a photo to submit this pin.");
      return;
    }

    // Lock the form and clear old errors while the request runs.
    setManualPinSubmitting(true);
    setManualPinError("");
    setManualPinDuplicate(null);
    try {
      // Build multipart form data so the photo is sent as a file.
      const uploadData = new FormData();
      // Attach the photo under the field name the upload route expects.
      uploadData.append("media", manualPinPhoto);
      // Upload the photo first; the route returns a storage path that the viewpoint will reference.
      const uploadResponse = await fetch("/api/upload", {
        method: "POST",
        body: uploadData,
      });
      // Parse the upload response, which holds the storage path on success or an error message.
      const uploaded = (await uploadResponse.json()) as {
        path?: string;
        error?: string;
      };
      // Treat a failed upload or a missing path as an error.
      if (!uploadResponse.ok || !uploaded.path) {
        throw new Error(uploaded.error ?? "The photo upload failed.");
      }

      // Trim the name that will become the viewpoint title.
      const title = manualPin.name.trim();
      // Create the viewpoint record that points at the uploaded photo.
      const saveResponse = await fetch("/api/viewpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Send title, one-paragraph description, coordinates, photo path, file name, and categories.
        body: JSON.stringify({
          // Title taken from the trimmed name.
          title,
          // Description is a rich-text document with a single paragraph.
          description: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  // Placeholder description saying a photo was submitted for this title.
                  { type: "text", text: `Photo submitted for ${title}.` },
                ],
              },
            ],
          },
          latitude: manualPin.latitude,
          longitude: manualPin.longitude,
          // Storage path from the upload, so the viewpoint can display the photo.
          mediaPath: uploaded.path,
          // Original file name, kept for reference.
          photoName: manualPinPhoto.name,
          // Categories chosen on the pin, or none if the pin has no list.
          categories: manualPin.categories ?? [],
        }),
      });
      // Parse the save response, which holds the viewpoint, a duplicate match, or an error.
      const saved = (await saveResponse.json()) as {
        viewpoint?: { id: string };
        error?: string;
        duplicate?: ExistingViewpoint;
      };
      // If the server found an existing viewpoint with this photo, show the duplicate notice.
      if (saved.duplicate) {
        // Show the match so the user can open it instead of creating a second copy.
        setManualPinDuplicate(saved.duplicate);
        // Stop here; the user decides what to do with the duplicate.
        return;
      }
      // Treat a non-OK response or a missing viewpoint id as a failure.
      if (!saveResponse.ok || !saved.viewpoint?.id) {
        throw new Error(saved.error ?? "The viewpoint could not be saved.");
      }

      // Go to the new viewpoint's page on success.
      router.push(`/viewpoints/${saved.viewpoint.id}`);
    // Turn any failure into a readable message for the form.
    } catch (error) {
      // Map the error to a user-facing string for display.
      setManualPinError(getFriendlyUploadError(error));
    // Always unlock the form, whether the submission worked or not.
    } finally {
      setManualPinSubmitting(false);
    }
  }

  // Block: Sign the user out in the browser, then return home and refresh server data.
  async function handleSignOut() {
    // Clear the previous sign-out error before trying again.
    setSignOutError("");
    try {
      // Sign out through the Supabase browser client; errors come back as a value, not a throw.
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      // Surface a Supabase sign-out error through the catch block below.
      if (error) throw error;
      // Replace the history entry so Back does not return to the signed-in page.
      router.replace("/");
      // Re-run server components so the signed-out state shows everywhere.
      router.refresh();
    } catch (error) {
      // Show the error message, or a generic one if the error is not an Error object.
      setSignOutError(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    }
  }

  // Block: Switch between street and satellite maps. Clears the old fallback notice.
  function toggleBasemap() {
    // Remove any earlier fallback notice on each toggle.
    setBasemapNotice("");
    // Re-arm the one-time satellite fallback whenever satellite is requested again.
    if (basemap === "street") satelliteFallbackHandledRef.current = false;
    // Flip the basemap between the two modes.
    setBasemap(basemap === "street" ? "satellite" : "street");
  }

  // Block: Map error handler. Satellite tile failures fall back to street once; other errors are logged.
  function handleMapError(event: MapErrorEvent) {
    // Only satellite tile failures are handled here; errors from other sources are logged.
    if (event.sourceId !== SATELLITE_SOURCE_ID) {
      // Keep MapLibre's default logging, which a custom onError replaces.
      console.error(event.error);
      return;
    }
    // Skip the rest of the failed tiles once the fallback has already run.
    if (satelliteFallbackHandledRef.current) return;
    // Mark the fallback as handled so the switch to street happens only once.
    satelliteFallbackHandledRef.current = true;
    // Log the satellite failure as a warning, since the fallback is intentional.
    console.warn("Satellite tiles failed; using street view.", event.error);
    // Switch to the street basemap, which is still available.
    setBasemap("street");
    // Tell the user why the map changed; shown in the status line below the map.
    setBasemapNotice("Satellite imagery is unavailable right now");
  }

  // Block: Map click handler. A cluster zooms in; a single point selects that place.
  function handleMapClick(event: MapLayerMouseEvent) {
    // Read the live map instance from the ref.
    const map = mapRef.current?.getMap();
    // Exit if the map is not ready yet.
    if (!map) return;

    // Look up the cluster or viewpoint point under the cursor.
    const [feature] = map.queryRenderedFeatures(event.point, {
      // Only the cluster and point layers are searched; other map features are ignored.
      layers: ["viewpoint-clusters", "viewpoint-points"],
    });
    // Ignore clicks on empty map space.
    if (!feature) return;

    // Cluster id is set on grouped points; single points do not have one.
    const clusterId = feature.properties?.cluster_id;
    // Clusters carry a numeric id; anything else is a single viewpoint.
    if (typeof clusterId === "number") {
      // Get the GeoJSON source that backs the cluster layer.
      const source = map.getSource("viewpoints");
      // Stop if the source is not GeoJSON, since only that type supports cluster zoom.
      if (source?.type !== "geojson") return;
      // Ask MapLibre for the zoom level at which this cluster splits apart.
      void (source as GeoJSONSource)
        .getClusterExpansionZoom(clusterId)
        // Once the zoom is known, ease the map to the cluster center at that zoom.
        .then((zoom) => {
          // Only point geometry has coordinates to center on.
          if (feature.geometry.type !== "Point") return;
          // Zoom in on the cluster so its member points become visible.
          map.easeTo({
            center: feature.geometry.coordinates as [number, number],
            zoom,
            duration: 500,
          });
        })
        // Log a failure instead of leaving the click without any feedback.
        .catch((error: unknown) => {
          console.error("Could not expand the viewpoint cluster.", error);
        });
      // Clusters are fully handled here, so stop before the point logic.
      return;
    }

    // Read the viewpoint id stored on the clicked point's properties.
    const viewpointId = feature.properties?.viewpointId;
    // Stop if the feature has no viewpoint id, for example the manual pin.
    if (typeof viewpointId !== "string") return;
    // Find the full viewpoint record in the visible list, so a filtered-out place is not selected.
    const viewpoint = mapViewpoints.find(
      (candidate) => candidate.id === viewpointId,
    );
    // Select it, which opens the summary card and flies the map to it.
    if (viewpoint) selectViewpoint(viewpoint);
  }

  // Block: Page layout. Welcome modal, top bar, map, filters, Near Me panel, places list, card, tools.
  return (
    <main className="discovery-shell">
      {/* Block: Welcome guide modal shown on first visit. Traps focus until it is dismissed. */}
      {onboardingOpen && (
        <div className="onboarding-backdrop" ref={onboardingBackdropRef}>
          <section
            aria-labelledby="onboarding-title"
            aria-modal="true"
            className="onboarding-modal"
            role="dialog"
          >
            {/* Close button in the top corner of the welcome guide. */}
            <button
              aria-label="Close welcome guide"
              className="onboarding-close"
              // Dismiss saves the choice, so the guide stays closed on the next visit.
              onClick={dismissOnboarding}
              ref={onboardingCloseRef}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
            {/* Welcome heading for the modal; the dialog is labelled by the title id below. */}
            <p className="eyebrow">Welcome to ViewFinder</p>
            <h1 id="onboarding-title">Find a place worth slowing down for.</h1>
            <div className="onboarding-steps">
              <div className="onboarding-step">
                {/* Block: Three short steps explaining how to explore, filter, and share. Icons are decorative. */}
                <span className="onboarding-icon">
                  <Compass aria-hidden="true" size={19} />
                </span>
                <div>
                  <strong>Explore the map</strong>
                  <p>
                    Drag to move, pinch or scroll to zoom, and select a marker
                    to view a place.
                  </p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="onboarding-icon">
                  <SlidersHorizontal aria-hidden="true" size={19} />
                </span>
                <div>
                  <strong>Search and filter</strong>
                  <p>
                    Use search or Filters to narrow down viewpoints and find a
                    view that fits.
                  </p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="onboarding-icon">
                  <MapPin aria-hidden="true" size={19} />
                </span>
                <div>
                  <strong>Share a viewpoint</strong>
                  <p>
                    Select Upload, add a photo and location details, then share
                    your good find.
                  </p>
                </div>
              </div>
            </div>
            {/* Button that dismisses the welcome guide. */}
            <button
              className="onboarding-primary"
              onClick={dismissOnboarding}
              type="button"
            >
              Explore the map
            </button>
          </section>
        </div>
      )}
      {/* Block: Top bar with home link, search, action buttons, and account controls. Menu state on phones. */}
      <header className={listOpen ? "map-topbar menu-open" : "map-topbar"}>
        {/* Home link: the wordmark that returns to the landing page. */}
        <Link
          className="wordmark map-wordmark"
          href="/"
          aria-label="ViewFinder home"
        >
          <span className="brand-mark" aria-hidden="true">
            <MapPin size={14} strokeWidth={1.7} />
          </span>
          <span>viewfinder</span>
        </Link>
        {/* Block: Search box that filters the visible places as the user types. */}
        <div className="map-search">
          <Search aria-hidden="true" size={17} />
          <input
            aria-label="Search places"
            ref={searchRef}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find somewhere…"
            value={search}
          />
        </div>
        {/* Block: Top bar buttons: Upload, Near Me, Filters, and the account controls on the right. */}
        <div className="topbar-actions">
          {/* Upload link to the viewpoint upload form. */}
          <Link className="quiet-button" href="/upload">
            <MapPin aria-hidden="true" size={16} />
            <span>Upload</span>
          </Link>
          {/* Near Me toggle; highlighted while the panel is open or a Near Me origin is set. */}
          <button
            aria-expanded={nearMeOpen}
            className={
              nearMeOpen || origin ? "quiet-button active" : "quiet-button"
            }
            onClick={toggleNearMe}
            type="button"
          >
            <LocateFixed aria-hidden="true" size={16} />
            <span>Near Me</span>
          </button>
          {/* Filters toggle. Closes Near Me, opens or closes the popover, and highlights when filters are active. */}
          <button
            aria-expanded={filtersOpen}
            className={
              filtersOpen || selectedCategories.length > 0
                ? "quiet-button active"
                : "quiet-button"
            }
            onClick={() => {
              setNearMeOpen(false);
              setFiltersOpen(!filtersOpen);
            }}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" size={16} />
            <span>Filters</span>
            {/* Badge with the number of active category filters. */}
            {selectedCategories.length > 0 && (
              <span className="filter-badge">
                {selectedCategories.length}
                <span className="sr-only"> active</span>
              </span>
            )}
          </button>
          <span className="topbar-divider" />
          {/* Account controls: signed-in users get Saved, Profile, optional Admin, Sign out; others get Sign in. */}
          {auth.status === "signed-in" ? (
            <>
              {/* Saved link to the signed-in user's bookmarked viewpoints. */}
              <Link className="quiet-button" href="/saved">
                <Bookmark aria-hidden="true" size={16} />
                <span>Saved</span>
              </Link>
              <Link className="quiet-button" href="/profile">
                <span>Profile</span>
              </Link>
              {/* Admin link appears only for accounts whose app role is admin. */}
              {auth.user.app_metadata?.role === "admin" && (
                <Link className="quiet-button" href="/admin">
                  <span>Admin</span>
                </Link>
              )}
              {/* Sign-out chip, with the first letter of the display name as its avatar. */}
              <button
                aria-label="Sign out"
                className="profile-chip"
                onClick={handleSignOut}
                type="button"
              >
                <span className="profile-avatar">
                  {/* Avatar letter: the first letter of the display name, uppercased. */}
                  {profileName.charAt(0).toUpperCase()}
                </span>
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <Link
              aria-label="Sign in or create an account"
              className="profile-chip"
              href="/login"
            >
              <span className="profile-avatar">G</span>
              <span>Sign in</span>
            </Link>
          )}
        </div>
        {/* Mobile toggle for the places list, shown only on phones where the top-bar buttons are hidden. */}
        <button
          aria-label="Places list"
          aria-expanded={listOpen}
          className="mobile-list-toggle"
          // Open or close the mobile places drawer.
          onClick={() => setListOpen(!listOpen)}
          ref={listToggleRef}
          type="button"
        >
          {listOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      {/* Block: Base map. Children are overlays: origin marker, viewpoint layers, manual pin, and controls. */}
      <BaseMap
        mapRef={mapRef}
        center={{
          longitude: initialMapView.longitude,
          latitude: initialMapView.latitude,
        }}
        // Description read by screen readers so keyboard users know how to pick a pin.
        description="Keyboard users: use the places list to select a viewpoint pin."
        label="Interactive map of Lawrence, Kansas viewpoints"
        pitch={initialMapView.pitch}
        zoom={initialMapView.zoom}
        bearing={initialMapView.bearing}
        basemap={basemap}
        onClick={handleMapClick}
        onError={handleMapError}
        // Right click on the map drops a manual pin at that spot.
        onContextMenu={(event) => {
          // Stop the browser context menu, since the right click is used for the pin drop instead.
          event.originalEvent.preventDefault();
          placeManualPin(event.lngLat.lng, event.lngLat.lat);
        }}
      >
        {/* Block: Marker for the Near Me origin, labelled "You are here" for assistive technology. */}
        {origin && (
          <Marker latitude={origin.latitude} longitude={origin.longitude}>
            <span
              aria-label="You are here"
              className="you-are-here"
              role="img"
              title="You are here"
            />
          </Marker>
        )}
        {/* Block: GeoJSON source of viewpoints, clustered so nearby pins group together at low zoom. */}
        <Source
          id="viewpoints"
          type="geojson"
          data={viewpointGeoJson}
          cluster
          // Cluster only below zoom 16, so single pins show when the user zooms in close.
          clusterMaxZoom={16}
          // Grouping radius in pixels; a larger value makes bigger clusters.
          clusterRadius={50}
        >
          {/* Block: Cluster circles, sized and colored by how many points each one holds. */}
          <Layer
            id="viewpoint-clusters"
            type="circle"
            // Only features that carry a point count are clusters.
            filter={["has", "point_count"]}
            paint={{
              // Step expression picks a darker green for larger clusters.
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#65775e",
                100,
                "#4c6047",
                500,
                "#30472f",
              ],
              // Step expression grows the circle as the cluster gets bigger.
              "circle-radius": [
                "step",
                ["get", "point_count"],
                18,
                100,
                24,
                500,
                30,
              ],
              // White outline keeps the circles readable over satellite imagery.
              "circle-stroke-color": "#fff",
              "circle-stroke-width": 2,
              "circle-opacity": 0.96,
            }}
          />
          {/* Block: Number label drawn on top of each cluster circle. */}
          <Layer
            id="viewpoint-cluster-count"
            type="symbol"
            // Only clusters, not single points, get a count label.
            filter={["has", "point_count"]}
            layout={{
              // Use the abbreviated count, such as 1.2k, from the source data.
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 12,
              // OpenFreeMap serves Noto Sans; "Open Sans Bold" returns 404.
              "text-font": ["Noto Sans Bold"],
            }}
            paint={{
              "text-color": "#fff",
            }}
          />
          {/* Block: Single viewpoint circles. The selected one is drawn in light colors to stand out. */}
          <Layer
            id="viewpoint-points"
            type="circle"
            // Single points are the features without a point count, the inverse of the cluster filter.
            filter={["!", ["has", "point_count"]]}
            paint={{
              "circle-color": [
                "case",
                ["==", ["get", "selected"], true],
                "#f8fbf5",
                "#65775e",
              ],
              // Selected point is larger, so the active place stands out on the map.
              "circle-radius": [
                "case",
                ["==", ["get", "selected"], true],
                10,
                7,
              ],
              // Selected point gets a dark outline; the others get a white one.
              "circle-stroke-color": [
                "case",
                ["==", ["get", "selected"], true],
                "#30472f",
                "#fff",
              ],
              "circle-stroke-width": [
                "case",
                ["==", ["get", "selected"], true],
                3,
                2,
              ],
            }}
          />
        </Source>
        {/* Block: Marker for the manual pin, rendered only while a manual pin exists. */}
        {manualPin && (
          <Marker
            anchor="bottom"
            latitude={manualPin.latitude}
            longitude={manualPin.longitude}
            onClick={(event) => {
              // Stop the click from reaching the map, which would clear or move the selection.
              event.originalEvent.stopPropagation();
              // Select the manual pin so its card appears.
              setSelected(manualPin);
              // Open the editing form only when the pin has no name yet.
              setManualPinEditing(!manualPin.name);
            }}
          >
            {/* Marker button, reachable by keyboard; labelled with the pin name when there is one. */}
            <button
              aria-label={
                manualPin.name
                  ? `View pin ${manualPin.name}`
                  : "Manually placed pin"
              }
              className={
                activeSelection?.id === manualPin.id
                  ? "map-marker selected"
                  : "map-marker"
              }
              // Stop the button click from bubbling up to the map click handler.
              onClick={(event) => event.stopPropagation()}
              title={manualPin.name || "Manually placed pin"}
              type="button"
            >
              <MapPin aria-hidden="true" size={18} />
            </button>
          </Marker>
        )}
        {/* Block: Map zoom and tilt control in the corner of the map. */}
        <div className="map-navigation">
          {/* Zoom and pitch buttons. The compass is hidden to keep the control small. */}
          <NavigationControl showCompass={false} visualizePitch />
        </div>
      </BaseMap>

      {/* Block: Filters popover. One checkbox group per category; a place must match all selected filters. */}
      {filtersOpen && (
        <div
          className="filter-popover"
          // Escape closes the popover from anywhere inside it.
          onKeyDown={(event) => {
            if (event.key === "Escape") setFiltersOpen(false);
          }}
        >
          {/* Close button in the top corner of the filters popover. */}
          <button
            aria-label="Close filters"
            className="filter-close"
            onClick={() => setFiltersOpen(false)}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
          {/* Note explaining that the filters combine with AND, not OR. */}
          <p>Places must match every filter you select.</p>
          {/* One fieldset per category group, each with its own legend. */}
          {categoryGroups.map((group) => (
            <fieldset className="filter-group" key={group.value}>
              <legend>{group.label}</legend>
              <div className="filter-options">
                {group.categories.map((category) => (
                  <label key={category.value}>
                    {/* Checkbox for one category; checked when that category is in the selection. */}
                    <input
                      // Checked state comes from the selection, so the UI reflects the current filter.
                      checked={selectedCategories.includes(category.value)}
                      onChange={() => toggleCategory(category.value)}
                      type="checkbox"
                    />
                    {category.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {/* Clear button appears only when at least one filter is active. */}
          {selectedCategories.length > 0 && (
            <button
              className="filter-clear"
              onClick={() => setSelectedCategories([])}
              type="button"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Block: Near Me panel, rendered only while open. Receives origin, radius, and result count. */}
      {nearMeOpen && (
        <NearMePanel
          // Clearing Near Me removes the origin, which returns the list to the full set.
          onClear={() => setOrigin(null)}
          onClose={() => setNearMeOpen(false)}
          onRadiusChange={setRadius}
          onSearch={searchNearMe}
          // Show results: close the panel and open the places list.
          onShowResults={() => {
            setNearMeOpen(false);
            setListOpen(true);
          }}
          origin={origin}
          radius={radius}
          resultCount={nearbyViewpoints?.length ?? 0}
        />
      )}

      {/* Block: Places list panel with heading, sort control, results, and footer. Slides in on phones. */}
      <aside className={`place-panel${listOpen ? " open" : ""}`}>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">
              {/* Eyebrow text: Near Me when active, otherwise the default tagline. */}
              {origin ? "Near Me" : "A good place to start"}
            </p>
            {/* Heading shows the radius when Near Me is active, otherwise the city name. */}
            <h1>{origin ? `Within ${radius} miles` : "Lawrence, Kansas"}</h1>
          </div>
        </div>
        <p className="panel-subtitle">
          {/* Subtitle explains Near Me and offers a clear action while it is active. */}
          {origin ? (
            <>
              Within your selected radius.{" "}
              <button
                className="near-me-clear"
                onClick={() => setOrigin(null)}
                type="button"
              >
                Clear Near Me
              </button>
            </>
          ) : (
            "A few favorite places, shared by locals."
          )}
        </p>
        {/* Show an error banner for sign-out or auth failures; a sign-out error takes priority. */}
        {(signOutError || (auth.status === "error" ? auth.error : "")) && (
          <p className="form-error map-data-error" role="alert">
            {signOutError || (auth.status === "error" ? auth.error : "")}
          </p>
        )}

        {/* Sort dropdown. Distance stays disabled until Near Me sets an origin. */}
        <label className="viewpoint-sort">
          Sort by
          {/* Store the picked sort value; the cast is safe because the options are fixed. */}
          <select value={effectiveSort} onChange={(event) => setSort(event.target.value as ViewpointSort)}>
            <option value="newest">Newest submission</option>
            <option value="rating">Average rating</option>
            {/* Distance is disabled without an origin, so it can only be picked through Near Me. */}
            <option value="distance" disabled={!origin}>Distance</option>
          </select>
          {!origin && <small>Use Near Me to sort by distance.</small>}
        </label>
        {/* Block: Scrollable list of place rows, labelled for assistive technology. */}
        <div className="place-list" aria-label="Nearby viewpoints">
          {/* Live region announcing how many places are shown, updated as the filters change. */}
          <p className="sr-only" role="status">
            {visibleViewpoints.length}{" "}
            {visibleViewpoints.length === 1 ? "place" : "places"} shown
          </p>
          {/* Block: List body. Shows error, loading, empty, no-match, or the place rows, in that order. */}
          {viewpointLoadFailed ? (
            // Error with retry; bumping loadAttempt re-runs the fetch effect.
            <InlineError
              message="Could not load viewpoints"
              onRetry={() => {
                setViewpointLoadFailed(false);
                setLoadAttempt((attempt) => attempt + 1);
              }}
              retryLabel="Retry"
            />
          // Still waiting for the first fetch to finish.
          ) : !submittedViewpoints ? (
            <p>Loading viewpoints…</p>
          // No viewpoints exist at all; show an empty state with a call to upload one.
          ) : viewpoints.length === 0 ? (
            <EmptyState
              action={
                <Link className="favorite-button" href="/upload">
                  Upload a viewpoint
                </Link>
              }
              description="Be the first to share a place worth slowing down for."
              icon={MapPin}
              title="No viewpoints yet"
            />
          // Viewpoints exist, but none match the search, filters, or radius.
          ) : visibleViewpoints.length === 0 ? (
            <div className="empty-search">
              <Search size={18} />
              <p>
                {/* Pick a message that names the active narrowing, so the user knows why the list is empty. */}
                {origin
                  ? search.trim() || selectedCategories.length > 0
                    ? `No matching places within ${radius} miles.`
                    : `No places within ${radius} miles.`
                  : selectedCategories.length > 0 && !search.trim()
                    ? "No viewpoints match the selected categories."
                    : "No places match that search."}
              </p>
              {/* Offer a one-click clear for the search text when a search is active. */}
              {search.trim() && (
                <button type="button" onClick={() => setSearch("")}>
                  Clear search
                </button>
              )}
              {/* Offer a one-click clear for the category filters. */}
              {selectedCategories.length > 0 && (
                <button type="button" onClick={() => setSelectedCategories([])}>
                  Clear filters
                </button>
              )}
              {/* Offer a one-click clear for Near Me when an origin is set. */}
              {origin && (
                <button type="button" onClick={() => setOrigin(null)}>
                  Clear Near Me
                </button>
              )}
            </div>
          // Block: Place rows. One button per visible viewpoint, highlighted when it is selected.
          ) : (
            visibleViewpoints.map((viewpoint) => (
              <button
                // Expose the selected state to assistive technology as a pressed toggle.
                aria-pressed={activeSelection?.id === viewpoint.id}
                className={
                  activeSelection?.id === viewpoint.id
                    ? "place-row selected"
                    : "place-row"
                }
                key={viewpoint.id}
                onClick={() => selectViewpoint(viewpoint)}
                type="button"
              >
                {/* Small image for each row; the thumbnail component handles a missing image. */}
                <ViewpointThumbnail
                  alt={viewpoint.name}
                  className="place-thumb"
                  src={viewpoint.image}
                />
                <span className="place-row-copy">
                  <strong>{viewpoint.name}</strong>
                  <span>
                    {/* Show only the first part of the area before the separator, such as the neighborhood name. */}
                    {viewpoint.area.split(" · ")[0]}
                    {/* Append the distance only when Near Me has computed one for this place. */}
                    {viewpoint.distanceMiles !== undefined &&
                      ` · ${formatMiles(viewpoint.distanceMiles)}`}
                  </span>
                  {/* Short note excerpt, styled to clamp to a few lines. */}
                  <span className="place-excerpt">{viewpoint.note}</span>
                  {/* Average rating, or the no-ratings text when there are no reviews. */}
                  <span>{formatRating(viewpoint)}</span>
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="place-arrow"
                  size={16}
                />
              </button>
            ))
          )}
        </div>

        {/* Footer button at the bottom of the list; closes the list on phones. */}
        <button
          className="panel-footer-button"
          onClick={closeList}
          type="button"
        >
          <Sparkles aria-hidden="true" size={15} />
          <span>Showing places to slow down</span>
        </button>
      </aside>

      {/* Block: Summary card for the selected place, or the manual pin form while a new pin is edited. */}
      {activeSelection && (
        <section
          aria-label={
            manualPin?.id === activeSelection.id
              ? "Manually placed pin summary"
              : `Selected viewpoint: ${activeSelection.name}`
          }
          // The card is hidden behind the list on phones while the list is open.
          className={listOpen ? "selected-card mobile-hidden" : "selected-card"}
        >
          {/* Show the pin form while the manual pin is being edited; otherwise show the place details. */}
          {manualPin?.id === activeSelection.id && manualPinEditing ? (
            <form className="manual-pin-form" onSubmit={submitManualPin}>
              <label>
                <span>Title</span>
                <input
                  autoFocus
                  // Lock the title input while the photo is uploading.
                  disabled={manualPinSubmitting}
                  // Limit the pin title to 80 characters.
                  maxLength={80}
                  // Keep the pin's name in state as the user types.
                  onChange={(event) =>
                    setManualPin((pin) =>
                      pin ? { ...pin, name: event.target.value } : pin,
                    )
                  }
                  placeholder="Name this pin"
                  // The required attribute blocks an empty title, so every pin gets a name.
                  required
                  value={manualPin.name}
                />
              </label>
              {/* Read-only coordinates of the dropped pin. */}
              <p className="manual-pin-coordinates">
                <span>Coordinates</span>
                {formatCoordinates(manualPin.latitude, manualPin.longitude)}
              </p>
              <label>
                <span>Photo</span>
                {/* Photo picker, limited to the accepted image types. */}
                <input
                  accept={PHOTO_ACCEPT}
                  disabled={manualPinSubmitting}
                  // Keep the first chosen file, or clear it when the picker is emptied.
                  onChange={(event) =>
                    setManualPinPhoto(event.target.files?.[0] ?? null)
                  }
                  // A photo is required to submit the pin.
                  required
                  type="file"
                />
                {manualPinPhoto && <small>{manualPinPhoto.name}</small>}
              </label>
              {/* Category checkboxes grouped the same way as the filters. */}
              <div className="manual-pin-category-groups">
                {categoryGroups.map((group) => (
                  <fieldset
                    className="manual-pin-category-group"
                    key={group.value}
                  >
                    <legend>{group.label}</legend>
                    <div className="manual-pin-category-options">
                      {/* Each category checkbox reflects whether that category is already on the pin. */}
                      {group.categories.map((category) => {
                        // A pin with no categories list is treated as having none checked.
                        const checked =
                          manualPin.categories?.includes(category.value) ??
                          false;
                        return (
                          <label key={category.value}>
                            <input
                              checked={checked}
                              disabled={manualPinSubmitting}
                              // Toggle this category on the pin: remove it if checked, add it otherwise.
                              onChange={() =>
                                setManualPin((pin) => {
                                  // Stop if the pin was cleared while this update was pending.
                                  if (!pin) return pin;
                                  // Copy the current categories, treating a missing list as empty.
                                  const current = pin.categories ?? [];
                                  return {
                                    ...pin,
                                    // Remove or add the category, based on the checked state read at render.
                                    categories: checked
                                      ? current.filter(
                                          (value) => value !== category.value,
                                        )
                                      : [...current, category.value],
                                  };
                                })
                              }
                              type="checkbox"
                            />
                            <span>{category.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
              {/* Show the submit error in an alert so screen readers announce it. */}
              {manualPinError && (
                <p className="form-error" role="alert">
                  {manualPinError}
                </p>
              )}
              {/* Show the duplicate notice with a link to the existing viewpoint. */}
              {manualPinDuplicate && (
                <DuplicateNotice viewpoint={manualPinDuplicate} />
              )}
              {/* Submit button, disabled while the photo is uploading. */}
              <button
                className="manual-pin-submit"
                disabled={manualPinSubmitting}
                type="submit"
              >
                {manualPinSubmitting ? "Submitting photo…" : "Submit photo"}
              </button>
            </form>
          ) : (
            // Block: Details view for the selected place: image, name, area, note, coordinates, distance, rating.
            <div className="selected-content">
              <button
                // Close button clears the selection and hides the card.
                aria-label="Close"
                className="selected-close"
                onClick={() => setSelected(null)}
                type="button"
              >
                <X aria-hidden="true" size={16} />
              </button>
              {/* Show the thumbnail only when the place has an image. */}
              {activeSelection.image && (
                <ViewpointThumbnail
                  alt={activeSelection.name}
                  className="selected-thumb"
                  src={activeSelection.image}
                />
              )}
              <div className="selected-copy">
                <h2>{activeSelection.name}</h2>
                {/* Area and note are hidden for an unsaved pin, which has none yet. */}
                {manualPin?.id !== activeSelection.id && (
                  <>
                    <p>{activeSelection.area.split(" · ")[0]}</p>
                    <p className="place-excerpt">{activeSelection.note}</p>
                  </>
                )}
                {/* Coordinates text, always shown. */}
                <p>
                  {formatCoordinates(
                    activeSelection.latitude,
                    activeSelection.longitude,
                  )}
                </p>
                {/* Distance and rating are hidden for a pin that is still being placed. */}
                {manualPin?.id !== activeSelection.id && (
                  <p>
                    {/* Distance from the origin, or a fallback text when no origin is known. */}
                    {distanceOrigin
                      ? `${formatMiles(distanceInMiles(distanceOrigin, activeSelection))} away`
                      : "Distance unavailable"}
                    {" · "}
                    {formatRating(activeSelection)}
                  </p>
                )}
                {/* List the chosen categories for a manual pin, when it has any. */}
                {manualPin?.id === activeSelection.id &&
                manualPin.categories?.length ? (
                  <ul
                    className="viewpoint-category-list"
                    aria-label="Pin categories"
                  >
                    {categoriesForValues(manualPin.categories).map(
                      ({ value, label }) => (
                        <li key={value}>{label}</li>
                      ),
                    )}
                  </ul>
                ) : null}
              </div>
              {/* Edit and remove actions for the manual pin, in place of the public place actions. */}
              {manualPin?.id === activeSelection.id ? (
                <div className="manual-pin-actions">
                  <button
                    aria-label="Edit manually placed pin"
                    className="round-arrow"
                    // Reopen the form to change the pin's name, photo, or categories.
                    onClick={() => setManualPinEditing(true)}
                    title="Edit pin"
                    type="button"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    aria-label="Remove manually placed pin"
                    className="round-arrow"
                    // Remove the pin and clear the selection so the card closes.
                    onClick={() => {
                      setManualPin(null);
                      setManualPinEditing(false);
                      setSelected(null);
                    }}
                    title="Remove pin"
                    type="button"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <>
                  {/* Public place actions: View details, directions, and share. */}
                  <Link
                    className="primary-button selected-details"
                    href={`/viewpoints/${activeSelection.id}`}
                  >
                    View details
                  </Link>
                  {/* Directions open in a new tab, using the URL built for this device. */}
                  <a
                    aria-label={`Get directions to ${activeSelection.name}`}
                    className="round-arrow directions-arrow"
                    href={directionsHref}
                    rel="noopener noreferrer"
                    target="_blank"
                    title="Get directions"
                  >
                    <Navigation aria-hidden="true" size={16} />
                  </a>
                  {/* Share button for the selected place; keyed by id so it resets when the place changes. */}
                  <ShareButton
                    key={activeSelection.id}
                    variant="icon"
                    viewpointId={activeSelection.id}
                    viewpointName={activeSelection.name}
                  />
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Status line for the basemap fallback notice, announced to screen readers. */}
      <p className="basemap-notice" role="status">
        {basemapNotice}
      </p>

      {/* Block: Map tool buttons on the right: satellite toggle, phone Near Me, and return to center. */}
      <div className="map-tools">
        {/* Toggle between satellite and street imagery. */}
        <button
          aria-label="Satellite view"
          aria-pressed={basemap === "satellite"}
          className="icon-button basemap-toggle"
          onClick={toggleBasemap}
          title={
            basemap === "satellite" ? "Switch to street view" : "Satellite view"
          }
          type="button"
        >
          {basemap === "satellite" ? (
            <MapIcon aria-hidden="true" size={17} />
          ) : (
            <Satellite aria-hidden="true" size={17} />
          )}
        </button>
        {/* The top-bar actions are hidden on phones, so repeat Near Me here. */}
        <button
          // Phone Near Me button mirrors the top-bar toggle and shares its open state.
          aria-expanded={nearMeOpen}
          aria-label="Near Me"
          className="icon-button near-me-mobile"
          onClick={toggleNearMe}
          title="Near Me"
          type="button"
        >
          <LocateFixed aria-hidden="true" size={17} />
        </button>
        {/* Button that returns the map to the starting view of Lawrence. */}
        <button
          aria-label="Return to map center"
          className="icon-button locate-button"
          // Fly back to the starting view using the same camera values as the first load.
          onClick={() =>
            mapRef.current?.flyTo({
              center: [initialMapView.longitude, initialMapView.latitude],
              zoom: initialMapView.zoom,
              pitch: initialMapView.pitch,
              bearing: initialMapView.bearing,
              duration: 900,
            })
          }
          title="Return to Lawrence"
          type="button"
        >
          <Crosshair size={17} />
        </button>
      </div>

      {/* Hint shown at the bottom of the map: right-click drops a pin. */}
      <div className="map-caption">
        {/* Decorative icon for the map hint caption; hidden from screen readers. */}
        <ListFilter aria-hidden="true" size={13} />
        <span>Right-click the map to drop a pin</span>
      </div>
    </main>
  );
}
