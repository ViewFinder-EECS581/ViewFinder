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

const initialMapView = {
  longitude: -95.2359095,
  latitude: 38.9497772,
  zoom: 14.4,
  pitch: 55,
  bearing: -18,
};

const emptySubscribe = () => () => {};

function formatRating(viewpoint: Viewpoint) {
  return viewpoint.reviewCount && viewpoint.averageRating !== undefined
    ? `${viewpoint.averageRating.toFixed(1)} (${viewpoint.reviewCount})`
    : "No ratings yet";
}

export function DiscoveryMap() {
  const mapRef = useRef<MapRef>(null);
  const router = useRouter();
  const auth = useAuthSession();
  const [selected, setSelected] = useState<Viewpoint | null>(null);
  const [manualPin, setManualPin] = useState<Viewpoint | null>(null);
  const [manualPinEditing, setManualPinEditing] = useState(false);
  const [manualPinPhoto, setManualPinPhoto] = useState<File | null>(null);
  const [manualPinSubmitting, setManualPinSubmitting] = useState(false);
  const [manualPinError, setManualPinError] = useState("");
  const [manualPinDuplicate, setManualPinDuplicate] =
    useState<ExistingViewpoint | null>(null);
  const [search, setSearch] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [sort, setSort] = useState<ViewpointSort>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<CategoryValue[]>(
    [],
  );
  const [submittedViewpoints, setSubmittedViewpoints] = useState<
    SubmittedViewpoint[] | null
  >(null);
  const [viewpointLoadFailed, setViewpointLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [signOutError, setSignOutError] = useState("");
  const viewpoints = useMemo(
    () => submittedViewpoints ?? [],
    [submittedViewpoints],
  );
  const [userPosition, setUserPosition] = useState<Coordinates | null>(null);
  const [nearMeOpen, setNearMeOpen] = useState(false);
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  const [radius, setRadius] = useState(RADIUS_DEFAULT_MILES);
  const [basemap, setBasemap] = useState<Basemap>("street");
  const [basemapNotice, setBasemapNotice] = useState("");
  // One fallback per satellite attempt: every failed tile fires its own error.
  const satelliteFallbackHandledRef = useRef(false);
  const onboardingDismissed = useSyncExternalStore(
    subscribeToOnboarding,
    getOnboardingDismissedSnapshot,
    () => true,
  );
  const onboardingOpen = !onboardingDismissed;
  const onboardingCloseRef = useRef<HTMLButtonElement>(null);
  const onboardingBackdropRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listToggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    fetchSubmittedViewpoints()
      .then((submitted) => {
        if (active) setSubmittedViewpoints(submitted);
      })
      .catch((error: unknown) => {
        console.error(error);
        if (active) setViewpointLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(({ coords }) =>
          setUserPosition({
            latitude: coords.latitude,
            longitude: coords.longitude,
          }),
        );
      })
      .catch(() => {});
  }, []);

  const dismissOnboarding = useCallback(() => {
    try {
      rememberOnboardingDismissal(window.localStorage);
    } catch {
      // The modal can still be dismissed when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!onboardingOpen) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const search = searchRef.current;
    const backdrop = onboardingBackdropRef.current;
    const background = [...(backdrop?.parentElement?.children ?? [])].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== backdrop,
    );
    background.forEach((el) => {
      el.inert = true;
    });
    onboardingCloseRef.current?.focus();
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") dismissOnboarding();
    }
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      background.forEach((el) => {
        el.inert = false;
      });
      (previouslyFocused && previouslyFocused !== document.body
        ? previouslyFocused
        : search
      )?.focus();
    };
  }, [dismissOnboarding, onboardingOpen]);

  const categoryFilteredViewpoints = useMemo(
    () => filterViewpointsByCategories(viewpoints, selectedCategories),
    [selectedCategories, viewpoints],
  );
  // Search and any attribute filters belong here, before the radius is applied.
  const filteredViewpoints = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categoryFilteredViewpoints.filter(
      (viewpoint) =>
        !query ||
        `${viewpoint.name} ${viewpoint.area} ${viewpoint.note}`.toLowerCase().includes(query),
    );
  }, [categoryFilteredViewpoints, search]);
  function toggleCategory(category: CategoryValue) {
    setSelectedCategories((current) =>
      current.includes(category)
        ? current.filter((selectedCategory) => selectedCategory !== category)
        : [...current, category],
    );
  }
  const nearbyViewpoints = useMemo(
    () => (origin ? findNearby(filteredViewpoints, origin, radius) : null),
    [filteredViewpoints, origin, radius],
  );
  const effectiveSort = sort === "distance" && !origin ? "newest" : sort;
  const visibleViewpoints = useMemo<(Viewpoint & { distanceMiles?: number })[]>(
    () => sortViewpoints(nearbyViewpoints ?? filteredViewpoints, effectiveSort),
    [nearbyViewpoints, filteredViewpoints, effectiveSort],
  );
  // While Near Me is active, the map shows exactly what the list shows.
  const mapViewpoints = nearbyViewpoints ?? filteredViewpoints;
  // Never leave the card on a place that Near Me has excluded.
  const activeSelection: Viewpoint | undefined =
    (manualPin && manualPin.id === selected?.id ? manualPin : undefined) ??
    visibleViewpoints.find((viewpoint) => viewpoint.id === selected?.id);
  const distanceOrigin = origin ?? userPosition;

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const directionsHref = !activeSelection
    ? ""
    : isClient
      ? getDirectionsUrl(activeSelection.latitude, activeSelection.longitude)
      : `https://www.google.com/maps/dir/?api=1&destination=${activeSelection.latitude}%2C${activeSelection.longitude}&travelmode=driving`;

  const viewpointGeoJson = useMemo(
    () => buildViewpointGeoJson(mapViewpoints, activeSelection?.id),
    [activeSelection?.id, mapViewpoints],
  );
  const metadataName =
    auth.status === "signed-in" ? auth.user.user_metadata.display_name : null;
  const profileName =
    typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim()
      : auth.status === "signed-in"
        ? (auth.user.email ?? "Account")
        : "Sign in";

  function toggleNearMe() {
    setFiltersOpen(false);
    setListOpen(false);
    setNearMeOpen((open) => !open);
  }

  function searchNearMe(next: Coordinates) {
    setOrigin(next);
    setSort("distance");
    mapRef.current?.flyTo({
      center: [next.longitude, next.latitude],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      duration: 900,
    });
  }

  function closeList() {
    // On mobile the panel hides; move focus to the visible toggle.
    if (listOpen && listToggleRef.current?.offsetParent) {
      listToggleRef.current.focus();
    }
    setListOpen(false);
  }

  function selectViewpoint(viewpoint: Viewpoint) {
    setSelected(viewpoint);
    mapRef.current?.flyTo({
      center: [viewpoint.longitude, viewpoint.latitude],
      zoom: 14.5,
      pitch: 55,
      bearing: -18,
      duration: 900,
    });
    closeList();
  }

  function placeManualPin(longitude: number, latitude: number) {
    const pin: Viewpoint = {
      id: `manual-${Date.now()}`,
      name: "",
      area: "Manually placed pin",
      latitude,
      longitude,
      note: "",
      image: "",
      categories: [],
    };
    setManualPin(pin);
    setManualPinPhoto(null);
    setManualPinError("");
    setManualPinDuplicate(null);
    setManualPinSubmitting(false);
    setManualPinEditing(true);
    setSelected(pin);
    setListOpen(false);
    setFiltersOpen(false);
    setNearMeOpen(false);
  }

  async function submitManualPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualPin || !manualPinPhoto) {
      setManualPinError("Choose a photo to submit this pin.");
      return;
    }

    setManualPinSubmitting(true);
    setManualPinError("");
    setManualPinDuplicate(null);
    try {
      const uploadData = new FormData();
      uploadData.append("media", manualPinPhoto);
      const uploadResponse = await fetch("/api/upload", {
        method: "POST",
        body: uploadData,
      });
      const uploaded = (await uploadResponse.json()) as {
        path?: string;
        error?: string;
      };
      if (!uploadResponse.ok || !uploaded.path) {
        throw new Error(uploaded.error ?? "The photo upload failed.");
      }

      const title = manualPin.name.trim();
      const saveResponse = await fetch("/api/viewpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: `Photo submitted for ${title}.` },
                ],
              },
            ],
          },
          latitude: manualPin.latitude,
          longitude: manualPin.longitude,
          mediaPath: uploaded.path,
          photoName: manualPinPhoto.name,
          categories: manualPin.categories ?? [],
        }),
      });
      const saved = (await saveResponse.json()) as {
        viewpoint?: { id: string };
        error?: string;
        duplicate?: ExistingViewpoint;
      };
      if (saved.duplicate) {
        setManualPinDuplicate(saved.duplicate);
        return;
      }
      if (!saveResponse.ok || !saved.viewpoint?.id) {
        throw new Error(saved.error ?? "The viewpoint could not be saved.");
      }

      router.push(`/viewpoints/${saved.viewpoint.id}`);
    } catch (error) {
      setManualPinError(getFriendlyUploadError(error));
    } finally {
      setManualPinSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSignOutError("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      if (error) throw error;
      router.replace("/");
      router.refresh();
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    }
  }

  function toggleBasemap() {
    setBasemapNotice("");
    if (basemap === "street") satelliteFallbackHandledRef.current = false;
    setBasemap(basemap === "street" ? "satellite" : "street");
  }

  function handleMapError(event: MapErrorEvent) {
    if (event.sourceId !== SATELLITE_SOURCE_ID) {
      // Keep MapLibre's default logging, which a custom onError replaces.
      console.error(event.error);
      return;
    }
    if (satelliteFallbackHandledRef.current) return;
    satelliteFallbackHandledRef.current = true;
    console.warn("Satellite tiles failed; using street view.", event.error);
    setBasemap("street");
    setBasemapNotice("Satellite imagery is unavailable right now");
  }

  function handleMapClick(event: MapLayerMouseEvent) {
    const map = mapRef.current?.getMap();
    if (!map) return;

    const [feature] = map.queryRenderedFeatures(event.point, {
      layers: ["viewpoint-clusters", "viewpoint-points"],
    });
    if (!feature) return;

    const clusterId = feature.properties?.cluster_id;
    if (typeof clusterId === "number") {
      const source = map.getSource("viewpoints");
      if (source?.type !== "geojson") return;
      void (source as GeoJSONSource)
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          if (feature.geometry.type !== "Point") return;
          map.easeTo({
            center: feature.geometry.coordinates as [number, number],
            zoom,
            duration: 500,
          });
        })
        .catch((error: unknown) => {
          console.error("Could not expand the viewpoint cluster.", error);
        });
      return;
    }

    const viewpointId = feature.properties?.viewpointId;
    if (typeof viewpointId !== "string") return;
    const viewpoint = mapViewpoints.find(
      (candidate) => candidate.id === viewpointId,
    );
    if (viewpoint) selectViewpoint(viewpoint);
  }

  return (
    <main className="discovery-shell">
      {onboardingOpen && (
        <div className="onboarding-backdrop" ref={onboardingBackdropRef}>
          <section
            aria-labelledby="onboarding-title"
            aria-modal="true"
            className="onboarding-modal"
            role="dialog"
          >
            <button
              aria-label="Close welcome guide"
              className="onboarding-close"
              onClick={dismissOnboarding}
              ref={onboardingCloseRef}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
            <p className="eyebrow">Welcome to ViewFinder</p>
            <h1 id="onboarding-title">Find a place worth slowing down for.</h1>
            <div className="onboarding-steps">
              <div className="onboarding-step">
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
      <header className={listOpen ? "map-topbar menu-open" : "map-topbar"}>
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
        <div className="topbar-actions">
          <Link className="quiet-button" href="/upload">
            <MapPin aria-hidden="true" size={16} />
            <span>Upload</span>
          </Link>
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
            {selectedCategories.length > 0 && (
              <span className="filter-badge">
                {selectedCategories.length}
                <span className="sr-only"> active</span>
              </span>
            )}
          </button>
          <span className="topbar-divider" />
          {auth.status === "signed-in" ? (
            <>
              <Link className="quiet-button" href="/saved">
                <Bookmark aria-hidden="true" size={16} />
                <span>Saved</span>
              </Link>
              <Link className="quiet-button" href="/profile">
                <span>Profile</span>
              </Link>
              {auth.user.app_metadata?.role === "admin" && (
                <Link className="quiet-button" href="/admin">
                  <span>Admin</span>
                </Link>
              )}
              <button
                aria-label="Sign out"
                className="profile-chip"
                onClick={handleSignOut}
                type="button"
              >
                <span className="profile-avatar">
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
        <button
          aria-label="Places list"
          aria-expanded={listOpen}
          className="mobile-list-toggle"
          onClick={() => setListOpen(!listOpen)}
          ref={listToggleRef}
          type="button"
        >
          {listOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      <BaseMap
        mapRef={mapRef}
        center={{
          longitude: initialMapView.longitude,
          latitude: initialMapView.latitude,
        }}
        description="Keyboard users: use the places list to select a viewpoint pin."
        label="Interactive map of Lawrence, Kansas viewpoints"
        pitch={initialMapView.pitch}
        zoom={initialMapView.zoom}
        bearing={initialMapView.bearing}
        basemap={basemap}
        onClick={handleMapClick}
        onError={handleMapError}
        onContextMenu={(event) => {
          event.originalEvent.preventDefault();
          placeManualPin(event.lngLat.lng, event.lngLat.lat);
        }}
      >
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
        <Source
          id="viewpoints"
          type="geojson"
          data={viewpointGeoJson}
          cluster
          clusterMaxZoom={16}
          clusterRadius={50}
        >
          <Layer
            id="viewpoint-clusters"
            type="circle"
            filter={["has", "point_count"]}
            paint={{
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#65775e",
                100,
                "#4c6047",
                500,
                "#30472f",
              ],
              "circle-radius": [
                "step",
                ["get", "point_count"],
                18,
                100,
                24,
                500,
                30,
              ],
              "circle-stroke-color": "#fff",
              "circle-stroke-width": 2,
              "circle-opacity": 0.96,
            }}
          />
          <Layer
            id="viewpoint-cluster-count"
            type="symbol"
            filter={["has", "point_count"]}
            layout={{
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 12,
              // OpenFreeMap serves Noto Sans; "Open Sans Bold" returns 404.
              "text-font": ["Noto Sans Bold"],
            }}
            paint={{
              "text-color": "#fff",
            }}
          />
          <Layer
            id="viewpoint-points"
            type="circle"
            filter={["!", ["has", "point_count"]]}
            paint={{
              "circle-color": [
                "case",
                ["==", ["get", "selected"], true],
                "#f8fbf5",
                "#65775e",
              ],
              "circle-radius": [
                "case",
                ["==", ["get", "selected"], true],
                10,
                7,
              ],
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
        {manualPin && (
          <Marker
            anchor="bottom"
            latitude={manualPin.latitude}
            longitude={manualPin.longitude}
            onClick={(event) => {
              event.originalEvent.stopPropagation();
              setSelected(manualPin);
              setManualPinEditing(!manualPin.name);
            }}
          >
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
              onClick={(event) => event.stopPropagation()}
              title={manualPin.name || "Manually placed pin"}
              type="button"
            >
              <MapPin aria-hidden="true" size={18} />
            </button>
          </Marker>
        )}
        <div className="map-navigation">
          <NavigationControl showCompass={false} visualizePitch />
        </div>
      </BaseMap>

      {filtersOpen && (
        <div
          className="filter-popover"
          onKeyDown={(event) => {
            if (event.key === "Escape") setFiltersOpen(false);
          }}
        >
          <button
            aria-label="Close filters"
            className="filter-close"
            onClick={() => setFiltersOpen(false)}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
          <p>Places must match every filter you select.</p>
          {categoryGroups.map((group) => (
            <fieldset className="filter-group" key={group.value}>
              <legend>{group.label}</legend>
              <div className="filter-options">
                {group.categories.map((category) => (
                  <label key={category.value}>
                    <input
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

      {nearMeOpen && (
        <NearMePanel
          onClear={() => setOrigin(null)}
          onClose={() => setNearMeOpen(false)}
          onRadiusChange={setRadius}
          onSearch={searchNearMe}
          onShowResults={() => {
            setNearMeOpen(false);
            setListOpen(true);
          }}
          origin={origin}
          radius={radius}
          resultCount={nearbyViewpoints?.length ?? 0}
        />
      )}

      <aside className={`place-panel${listOpen ? " open" : ""}`}>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">
              {origin ? "Near Me" : "A good place to start"}
            </p>
            <h1>{origin ? `Within ${radius} miles` : "Lawrence, Kansas"}</h1>
          </div>
        </div>
        <p className="panel-subtitle">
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
        {(signOutError || (auth.status === "error" ? auth.error : "")) && (
          <p className="form-error map-data-error" role="alert">
            {signOutError || (auth.status === "error" ? auth.error : "")}
          </p>
        )}

        <label className="viewpoint-sort">
          Sort by
          <select value={effectiveSort} onChange={(event) => setSort(event.target.value as ViewpointSort)}>
            <option value="newest">Newest submission</option>
            <option value="rating">Average rating</option>
            <option value="distance" disabled={!origin}>Distance</option>
          </select>
          {!origin && <small>Use Near Me to sort by distance.</small>}
        </label>
        <div className="place-list" aria-label="Nearby viewpoints">
          <p className="sr-only" role="status">
            {visibleViewpoints.length}{" "}
            {visibleViewpoints.length === 1 ? "place" : "places"} shown
          </p>
          {viewpointLoadFailed ? (
            <InlineError
              message="Could not load viewpoints"
              onRetry={() => {
                setViewpointLoadFailed(false);
                setLoadAttempt((attempt) => attempt + 1);
              }}
              retryLabel="Retry"
            />
          ) : !submittedViewpoints ? (
            <p>Loading viewpoints…</p>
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
          ) : visibleViewpoints.length === 0 ? (
            <div className="empty-search">
              <Search size={18} />
              <p>
                {origin
                  ? search.trim() || selectedCategories.length > 0
                    ? `No matching places within ${radius} miles.`
                    : `No places within ${radius} miles.`
                  : selectedCategories.length > 0 && !search.trim()
                    ? "No viewpoints match the selected categories."
                    : "No places match that search."}
              </p>
              {search.trim() && (
                <button type="button" onClick={() => setSearch("")}>
                  Clear search
                </button>
              )}
              {selectedCategories.length > 0 && (
                <button type="button" onClick={() => setSelectedCategories([])}>
                  Clear filters
                </button>
              )}
              {origin && (
                <button type="button" onClick={() => setOrigin(null)}>
                  Clear Near Me
                </button>
              )}
            </div>
          ) : (
            visibleViewpoints.map((viewpoint) => (
              <button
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
                <ViewpointThumbnail
                  alt={viewpoint.name}
                  className="place-thumb"
                  src={viewpoint.image}
                />
                <span className="place-row-copy">
                  <strong>{viewpoint.name}</strong>
                  <span>
                    {viewpoint.area.split(" · ")[0]}
                    {viewpoint.distanceMiles !== undefined &&
                      ` · ${formatMiles(viewpoint.distanceMiles)}`}
                  </span>
                  <span className="place-excerpt">{viewpoint.note}</span>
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

        <button
          className="panel-footer-button"
          onClick={closeList}
          type="button"
        >
          <Sparkles aria-hidden="true" size={15} />
          <span>Showing places to slow down</span>
        </button>
      </aside>

      {activeSelection && (
        <section
          aria-label={
            manualPin?.id === activeSelection.id
              ? "Manually placed pin summary"
              : `Selected viewpoint: ${activeSelection.name}`
          }
          className={listOpen ? "selected-card mobile-hidden" : "selected-card"}
        >
          {manualPin?.id === activeSelection.id && manualPinEditing ? (
            <form className="manual-pin-form" onSubmit={submitManualPin}>
              <label>
                <span>Title</span>
                <input
                  autoFocus
                  disabled={manualPinSubmitting}
                  maxLength={80}
                  onChange={(event) =>
                    setManualPin((pin) =>
                      pin ? { ...pin, name: event.target.value } : pin,
                    )
                  }
                  placeholder="Name this pin"
                  required
                  value={manualPin.name}
                />
              </label>
              <p className="manual-pin-coordinates">
                <span>Coordinates</span>
                {formatCoordinates(manualPin.latitude, manualPin.longitude)}
              </p>
              <label>
                <span>Photo</span>
                <input
                  accept={PHOTO_ACCEPT}
                  disabled={manualPinSubmitting}
                  onChange={(event) =>
                    setManualPinPhoto(event.target.files?.[0] ?? null)
                  }
                  required
                  type="file"
                />
                {manualPinPhoto && <small>{manualPinPhoto.name}</small>}
              </label>
              <div className="manual-pin-category-groups">
                {categoryGroups.map((group) => (
                  <fieldset
                    className="manual-pin-category-group"
                    key={group.value}
                  >
                    <legend>{group.label}</legend>
                    <div className="manual-pin-category-options">
                      {group.categories.map((category) => {
                        const checked =
                          manualPin.categories?.includes(category.value) ??
                          false;
                        return (
                          <label key={category.value}>
                            <input
                              checked={checked}
                              disabled={manualPinSubmitting}
                              onChange={() =>
                                setManualPin((pin) => {
                                  if (!pin) return pin;
                                  const current = pin.categories ?? [];
                                  return {
                                    ...pin,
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
              {manualPinError && (
                <p className="form-error" role="alert">
                  {manualPinError}
                </p>
              )}
              {manualPinDuplicate && (
                <DuplicateNotice viewpoint={manualPinDuplicate} />
              )}
              <button
                className="manual-pin-submit"
                disabled={manualPinSubmitting}
                type="submit"
              >
                {manualPinSubmitting ? "Submitting photo…" : "Submit photo"}
              </button>
            </form>
          ) : (
            <div className="selected-content">
              <button
                aria-label="Close"
                className="selected-close"
                onClick={() => setSelected(null)}
                type="button"
              >
                <X aria-hidden="true" size={16} />
              </button>
              {activeSelection.image && (
                <ViewpointThumbnail
                  alt={activeSelection.name}
                  className="selected-thumb"
                  src={activeSelection.image}
                />
              )}
              <div className="selected-copy">
                <h2>{activeSelection.name}</h2>
                {manualPin?.id !== activeSelection.id && (
                  <>
                    <p>{activeSelection.area.split(" · ")[0]}</p>
                    <p className="place-excerpt">{activeSelection.note}</p>
                  </>
                )}
                <p>
                  {formatCoordinates(
                    activeSelection.latitude,
                    activeSelection.longitude,
                  )}
                </p>
                {manualPin?.id !== activeSelection.id && (
                  <p>
                    {distanceOrigin
                      ? `${formatMiles(distanceInMiles(distanceOrigin, activeSelection))} away`
                      : "Distance unavailable"}
                    {" · "}
                    {formatRating(activeSelection)}
                  </p>
                )}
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
              {manualPin?.id === activeSelection.id ? (
                <div className="manual-pin-actions">
                  <button
                    aria-label="Edit manually placed pin"
                    className="round-arrow"
                    onClick={() => setManualPinEditing(true)}
                    title="Edit pin"
                    type="button"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    aria-label="Remove manually placed pin"
                    className="round-arrow"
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
                  <Link
                    className="primary-button selected-details"
                    href={`/viewpoints/${activeSelection.id}`}
                  >
                    View details
                  </Link>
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

      <p className="basemap-notice" role="status">
        {basemapNotice}
      </p>

      <div className="map-tools">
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
          aria-expanded={nearMeOpen}
          aria-label="Near Me"
          className="icon-button near-me-mobile"
          onClick={toggleNearMe}
          title="Near Me"
          type="button"
        >
          <LocateFixed aria-hidden="true" size={17} />
        </button>
        <button
          aria-label="Return to map center"
          className="icon-button locate-button"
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

      <div className="map-caption">
        <ListFilter aria-hidden="true" size={13} />
        <span>Right-click the map to drop a pin</span>
      </div>
    </main>
  );
}
