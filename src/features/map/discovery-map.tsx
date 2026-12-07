"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Compass,
  Crosshair,
  ListFilter,
  LocateFixed,
  MapPin,
  Menu,
  Navigation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import {
  lightingAstronomyCategories,
  mockViewpoints,
  type LightingAstronomyCategory,
  type Viewpoint,
} from "@/lib/mock-viewpoints";
import { getAllViewpoints, subscribeToViewpoints } from "@/lib/viewpoint-store";
import{ 
  fetchSubmittedViewpoints,
  getAllViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { BaseMap } from "@/features/map/base-map";
import { getDirectionsUrl } from "@/features/viewpoints/directions";
import { isVideoMediaUrl } from "@/features/viewpoints/detail-model";
import {
  getOnboardingDismissedSnapshot,
  rememberOnboardingDismissal,
  subscribeToOnboarding,
} from "@/features/map/onboarding";
import { filterViewpointsByLightingAstronomy } from "@/features/map/lighting-astronomy-filter";
import {
  findNearby,
  formatMiles,
  RADIUS_DEFAULT_MILES,
  type Coordinates,
} from "@/features/map/near-me";
import { NearMePanel } from "@/features/map/near-me-panel";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const initialMapView = {
  longitude: mockViewpoints[0].longitude,
  latitude: mockViewpoints[0].latitude,
  zoom: 14.4,
  pitch: 55,
  bearing: -18,
};

export function DiscoveryMap() {
  const mapRef = useRef<MapRef>(null);
  const router = useRouter();
  const auth = useAuthSession();
  const [selected, setSelected] = useState<Viewpoint>(mockViewpoints[0]);
  const [search, setSearch] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<
    LightingAstronomyCategory[]
  >([]);
  const [submittedViewpoints, setSubmittedViewpoints] = useState<
    SubmittedViewpoint[]
  >([]);
  const [viewpointLoadError, setViewpointLoadError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const viewpoints = useMemo(
    () => getAllViewpoints(submittedViewpoints),
    [submittedViewpoints],
  );
  const [nearMeOpen, setNearMeOpen] = useState(false);
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  const [radius, setRadius] = useState(RADIUS_DEFAULT_MILES);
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
        if (active) {
          setViewpointLoadError(
            error instanceof Error
              ? error.message
              : "Could not load shared viewpoints.",
          );
        }
      });
    return () => {
      active = false;
    };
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
    () => filterViewpointsByLightingAstronomy(viewpoints, selectedCategories),
    [selectedCategories, viewpoints],
  );
  // Search and any attribute filters belong here, before the radius is applied.
  const filteredViewpoints = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categoryFilteredViewpoints.filter(
      (viewpoint) =>
        !query ||
        `${viewpoint.name} ${viewpoint.area}`.toLowerCase().includes(query),
    );
  }, [categoryFilteredViewpoints, search]);
  const activeSelection =
    categoryFilteredViewpoints.find(
      (viewpoint) => viewpoint.id === selected.id,
    ) ??
    categoryFilteredViewpoints[0] ??
    selected;

  function toggleCategory(category: LightingAstronomyCategory) {
    setSelectedCategories((current) =>
      current.includes(category)
        ? current.filter((selectedCategory) => selectedCategory !== category)
        : [...current, category],
    );
  const nearbyViewpoints = useMemo(
    () => (origin ? findNearby(filteredViewpoints, origin, radius) : null),
    [filteredViewpoints, origin, radius],
  );
  const visibleViewpoints: (Viewpoint & { distanceMiles?: number })[] =
    nearbyViewpoints ?? filteredViewpoints;
  // While Near Me is active, the map shows exactly what the list shows.
  const mapViewpoints = nearbyViewpoints ?? viewpoints;
  // Never leave the card on a place that Near Me has excluded.
  const activeSelection: Viewpoint | undefined = nearbyViewpoints
    ? (nearbyViewpoints.find((viewpoint) => viewpoint.id === selected.id) ??
      nearbyViewpoints[0])
    : selected;
  const selectedIsVideo = activeSelection
    ? isVideoMediaUrl(activeSelection.image)
    : false;
  const metadataName =
    auth.status === "signed-in" ? auth.user.user_metadata.display_name : null;
  const profileName =
    typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim()
      : auth.status === "signed-in"
        ? auth.user.email ?? "Account"
        : "Sign in";

  function toggleNearMe() {
    setFiltersOpen(false);
    setListOpen(false);
    setNearMeOpen((open) => !open);
  }

  function searchNearMe(next: Coordinates) {
    setOrigin(next);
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
                  <p>Drag to move, pinch or scroll to zoom, and select a marker to view a place.</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="onboarding-icon">
                  <SlidersHorizontal aria-hidden="true" size={19} />
                </span>
                <div>
                  <strong>Search and filter</strong>
                  <p>Use search or Filters to narrow down viewpoints and find a view that fits.</p>
                </div>
              </div>
              <div className="onboarding-step">
                <span className="onboarding-icon">
                  <MapPin aria-hidden="true" size={19} />
                </span>
                <div>
                  <strong>Share a viewpoint</strong>
                  <p>Select Upload, add a photo and location details, then share your good find.</p>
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
      <BaseMap
        mapRef={mapRef}
        center={{
          longitude: initialMapView.longitude,
          latitude: initialMapView.latitude,
        }}
        label="Interactive map of Lawrence, Kansas viewpoints"
        pitch={initialMapView.pitch}
        zoom={initialMapView.zoom}
        bearing={initialMapView.bearing}
      >
        {categoryFilteredViewpoints.map((viewpoint, index) => {
          const isSelected = activeSelection.id === viewpoint.id;
          return (
            <Marker
              anchor="bottom"
              key={viewpoint.id}
              latitude={viewpoint.latitude}
              longitude={viewpoint.longitude}
              onClick={(event) => {
                event.originalEvent.stopPropagation();
                selectViewpoint(viewpoint);
              }}
            >
              <button
                aria-label={`View ${viewpoint.name}`}
                className={isSelected ? "map-marker selected" : "map-marker"}
                onClick={(event) => event.stopPropagation()}
                title={viewpoint.name}
                type="button"
              >
                {isSelected ? (
                  <MapPin aria-hidden="true" size={18} />
                ) : (
                  <span>{String(index + 1).padStart(2, "0")}</span>
                )}
              </button>
            </Marker>
          );
        })}
        <div className="map-navigation">
          <NavigationControl showCompass={false} visualizePitch />
        </div>
      </BaseMap>

      <header className="map-topbar">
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
            className={nearMeOpen || origin ? "quiet-button active" : "quiet-button"}
            onClick={toggleNearMe}
            type="button"
          >
            <LocateFixed aria-hidden="true" size={16} />
            <span>Near Me</span>
          </button>
          <button
            aria-expanded={filtersOpen}
            className={filtersOpen ? "quiet-button active" : "quiet-button"}
            onClick={() => {
              setNearMeOpen(false);
              setFiltersOpen(!filtersOpen);
            }}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" size={16} />
            <span>Filters</span>
          </button>
          <span className="topbar-divider" />
          {auth.status === "signed-in" ? (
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
          ) : (
            <Link
              aria-label="Sign in or create an account"
              className="profile-chip"
              href="/"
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
        label="Interactive map of Lawrence, Kansas viewpoints"
        pitch={initialMapView.pitch}
        zoom={initialMapView.zoom}
        bearing={initialMapView.bearing}
      >
        {origin && (
          <Marker latitude={origin.latitude} longitude={origin.longitude}>
            <span aria-label="You are here" className="you-are-here" role="img" title="You are here" />
          </Marker>
        )}
        {mapViewpoints.map((viewpoint, index) => {
          const isSelected = activeSelection?.id === viewpoint.id;
          return (
            <Marker
              anchor="bottom"
              key={viewpoint.id}
              latitude={viewpoint.latitude}
              longitude={viewpoint.longitude}
              onClick={(event) => {
                event.originalEvent.stopPropagation();
                selectViewpoint(viewpoint);
              }}
            >
              <button
                aria-label={`View ${viewpoint.name}`}
                className={isSelected ? "map-marker selected" : "map-marker"}
                onClick={(event) => event.stopPropagation()}
                title={viewpoint.name}
                type="button"
              >
                {isSelected ? (
                  <MapPin aria-hidden="true" size={18} />
                ) : (
                  <span>{String(index + 1).padStart(2, "0")}</span>
                )}
              </button>
            </Marker>
          );
        })}
        <div className="map-navigation">
          <NavigationControl showCompass={false} visualizePitch />
        </div>
      </BaseMap>

      {filtersOpen && (
        <div className="filter-popover">
          <div>
            <strong>Lighting &amp; astronomy</strong>
            <p>Find places for the light or event you want to see.</p>
          </div>
          <div className="filter-options">
            {lightingAstronomyCategories.map((category) => (
              <button
                aria-pressed={selectedCategories.includes(category.value)}
                key={category.value}
                onClick={() => toggleCategory(category.value)}
                type="button"
              >
                {category.label}
              </button>
            ))}
          </div>
          <div className="filter-coming-soon">
            <span>More categories coming soon</span>
            <button disabled type="button">
              Water
            </button>
            <button disabled type="button">
              Forest
            </button>
          </div>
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
              Nearest first, by straight-line distance.{" "}
              <button className="near-me-clear" onClick={() => setOrigin(null)} type="button">
                Clear Near Me
              </button>
            </>
          ) : (
            "A few favorite places, shared by locals."
          )}
        </p>
        {(viewpointLoadError ||
          signOutError ||
          (auth.status === "error" ? auth.error : "")) && (
          <p className="form-error map-data-error" role="alert">
            {viewpointLoadError ||
              signOutError ||
              (auth.status === "error" ? auth.error : "")}
          </p>
        )}

        <div className="place-list" aria-label="Nearby viewpoints">
          <p className="sr-only" role="status">
            {visibleViewpoints.length}{" "}
            {visibleViewpoints.length === 1 ? "place" : "places"} shown
          </p>
          {visibleViewpoints.length === 0 ? (
            <div className="empty-search">
              <Search size={18} />
              <p>
                {!origin
                  ? "No places match that search."
                  : search.trim()
                    ? `No matching places within ${radius} miles.`
                    : `No places within ${radius} miles.`}
              </p>
              {search.trim() ? (
                <>
                  <button type="button" onClick={() => setSearch("")}>
                    Clear search
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setSelectedCategories([]);
                  }}
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setOrigin(null)}>
                  Clear Near Me
                </button>
              )}
            </div>
          ) : (
            visibleViewpoints.map((viewpoint, index) => (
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
                <span className="place-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="place-row-copy">
                  <strong>{viewpoint.name}</strong>
                  <span>
                    {viewpoint.area.split(" · ")[0]}
                    {viewpoint.distanceMiles !== undefined &&
                      ` · ${formatMiles(viewpoint.distanceMiles)}`}
                  </span>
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
          aria-label={`Selected viewpoint: ${activeSelection.name}`}
          className={listOpen ? "selected-card mobile-hidden" : "selected-card"}
        >
          <div
            aria-hidden="true"
            className={selectedIsVideo ? "selected-image selected-video" : "selected-image"}
            style={selectedIsVideo ? undefined : { backgroundImage: `url("${activeSelection.image}")` }}
          >
            {selectedIsVideo ? (
              <span className="image-tag">
                <Video size={13} />
                Video
              </span>
            ) : (
              <span className="image-tag">
                <Compass size={13} />
                Worth the detour
              </span>
            )}
          </div>
          <div className="selected-content">
            <div className="selected-copy">
              <span className="eyebrow">{activeSelection.area}</span>
              <h2>{activeSelection.name}</h2>
              <p>{activeSelection.note}</p>
            </div>
            <Link
              aria-label={`Open ${activeSelection.name} detail`}
              className="round-arrow"
              href={`/viewpoints/${activeSelection.id}`}
              title="Open viewpoint detail"
            >
              <ArrowUpRight size={18} />
            </Link>
            <a
              aria-label={`Get directions to ${activeSelection.name}`}
              className="round-arrow directions-arrow"
              href={getDirectionsUrl(activeSelection.latitude, activeSelection.longitude)}
              rel="noopener noreferrer"
              target="_blank"
              title="Get directions"
            >
              <Navigation aria-hidden="true" size={16} />
            </a>
          </div>
        </section>
      )}

      <div className="map-tools">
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
        <span>Small finds, close to home</span>
      </div>
    </main>
  );
}
}
