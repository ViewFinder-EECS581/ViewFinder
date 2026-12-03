"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import Link from "next/link";
import {
  ArrowUpRight,
  Compass,
  Crosshair,
  ListFilter,
  MapPin,
  Menu,
  Navigation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { mockViewpoints, type Viewpoint } from "@/lib/mock-viewpoints";
import {
  getAllViewpoints,
  subscribeToViewpoints,
} from "@/lib/viewpoint-store";
import { BaseMap } from "@/features/map/base-map";
import { getDirectionsUrl } from "@/features/viewpoints/directions";
import { isVideoMediaUrl } from "@/features/viewpoints/detail-model";
import {
  getOnboardingDismissedSnapshot,
  rememberOnboardingDismissal,
  subscribeToOnboarding,
} from "@/features/map/onboarding";

const initialMapView = {
  longitude: mockViewpoints[0].longitude,
  latitude: mockViewpoints[0].latitude,
  zoom: 14.4,
  pitch: 55,
  bearing: -18,
};

export function DiscoveryMap() {
  const mapRef = useRef<MapRef>(null);
  const [selected, setSelected] = useState<Viewpoint>(mockViewpoints[0]);
  const [search, setSearch] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewpoints, setViewpoints] = useState(getAllViewpoints);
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
    return subscribeToViewpoints(() => setViewpoints(getAllViewpoints()));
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

  const visibleViewpoints = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return viewpoints;
    return viewpoints.filter((viewpoint) =>
      `${viewpoint.name} ${viewpoint.area}`.toLowerCase().includes(query),
    );
  }, [search, viewpoints]);
  const selectedIsVideo = isVideoMediaUrl(selected.image);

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
            aria-expanded={filtersOpen}
            className={filtersOpen ? "quiet-button active" : "quiet-button"}
            onClick={() => setFiltersOpen(!filtersOpen)}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" size={16} />
            <span>Filters</span>
          </button>
          <span className="topbar-divider" />
          <Link
            aria-label="Sign in or create an account"
            className="profile-chip"
            href="/"
          >
            <span className="profile-avatar">G</span>
            <span>Sign in</span>
          </Link>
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
        {viewpoints.map((viewpoint, index) => {
          const isSelected = selected.id === viewpoint.id;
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
            <strong>Find your kind of view</strong>
            <p>These filters are a preview for now.</p>
          </div>
          <div className="filter-options">
            <button disabled type="button">
              Water
            </button>
            <button disabled type="button">
              Forest
            </button>
            <button disabled type="button">
              City lights
            </button>
          </div>
        </div>
      )}

      <aside className={`place-panel${listOpen ? " open" : ""}`}>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">A good place to start</p>
            <h1>Lawrence, Kansas</h1>
          </div>
        </div>
        <p className="panel-subtitle">
          A few favorite places, shared by locals.
        </p>

        <div className="place-list" aria-label="Nearby viewpoints">
          <p className="sr-only" role="status">
            {visibleViewpoints.length}{" "}
            {visibleViewpoints.length === 1 ? "place" : "places"} shown
          </p>
          {visibleViewpoints.length === 0 ? (
            <div className="empty-search">
              <Search size={18} />
              <p>No places match that search.</p>
              <button type="button" onClick={() => setSearch("")}>
                Clear search
              </button>
            </div>
          ) : (
            visibleViewpoints.map((viewpoint, index) => (
              <button
                aria-pressed={selected.id === viewpoint.id}
                className={
                  selected.id === viewpoint.id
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
                  <span>{viewpoint.area.split(" · ")[0]}</span>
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

      <section
        aria-label={`Selected viewpoint: ${selected.name}`}
        className={listOpen ? "selected-card mobile-hidden" : "selected-card"}
      >
        <div
          aria-hidden="true"
          className={selectedIsVideo ? "selected-image selected-video" : "selected-image"}
          style={selectedIsVideo ? undefined : { backgroundImage: `url("${selected.image}")` }}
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
            <span className="eyebrow">{selected.area}</span>
            <h2>{selected.name}</h2>
            <p>{selected.note}</p>
          </div>
          <Link
            aria-label={`Open ${selected.name} detail`}
            className="round-arrow"
            href={`/viewpoints/${selected.id}`}
            title="Open viewpoint detail"
          >
            <ArrowUpRight size={18} />
          </Link>
          <a
            aria-label={`Get directions to ${selected.name}`}
            className="round-arrow directions-arrow"
            href={getDirectionsUrl(selected.latitude, selected.longitude)}
            rel="noopener noreferrer"
            target="_blank"
            title="Get directions"
          >
            <Navigation aria-hidden="true" size={16} />
          </a>
        </div>
      </section>

      <div className="map-tools">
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
