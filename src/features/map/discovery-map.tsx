"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Building2,
  Compass,
  Crosshair,
  ListFilter,
  MapPin,
  Menu,
  Navigation,
  Search,
  SlidersHorizontal,
  Trees,
  Video,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { mockViewpoints, type Viewpoint } from "@/lib/mock-viewpoints";
import {
  fetchSubmittedViewpoints,
  getAllViewpoints,
  type SubmittedViewpoint,
} from "@/lib/viewpoint-store";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { BaseMap } from "@/features/map/base-map";
import { getDirectionsUrl } from "@/features/viewpoints/directions";
import {
  getViewpointFeature,
  type ViewpointFeature,
} from "@/features/map/viewpoint-feature";

const viewpointFeatureIcons: Record<ViewpointFeature, LucideIcon> = {
  water: Waves,
  forest: Trees,
  "city lights": Building2,
  pin: MapPin,
};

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
  const [mapFocused, setMapFocused] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [submittedViewpoints, setSubmittedViewpoints] = useState<
    SubmittedViewpoint[]
  >([]);
  const [viewpointLoadError, setViewpointLoadError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const viewpoints = useMemo(
    () => getAllViewpoints(submittedViewpoints),
    [submittedViewpoints],
  );
  const selectedIsVideo =
    "mediaType" in selected && selected.mediaType === "video";
  useEffect(() => {
    let active = true;
    void fetchSubmittedViewpoints()
      .then((submitted) => {
        if (active) setSubmittedViewpoints(submitted);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setViewpointLoadError(
          error instanceof Error
            ? error.message
            : "Could not load viewpoints from Supabase.",
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!locationError) return;
    const timeoutId = window.setTimeout(() => setLocationError(""), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [locationError]);

  const visibleViewpoints = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return viewpoints;
    return viewpoints.filter((viewpoint) =>
      `${viewpoint.name} ${viewpoint.area}`.toLowerCase().includes(query),
    );
  }, [search, viewpoints]);

  function selectViewpoint(viewpoint: Viewpoint) {
    setSelected(viewpoint);
    mapRef.current?.flyTo({
      center: [viewpoint.longitude, viewpoint.latitude],
      zoom: 14.5,
      pitch: 55,
      bearing: -18,
      duration: 900,
    });
    setListOpen(false);
  }

  function centerOnUserLocation() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("Location is unavailable in this browser.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocating(false);
        mapRef.current?.flyTo({
          center: [coords.longitude, coords.latitude],
          zoom: 14.4,
          pitch: initialMapView.pitch,
          bearing: initialMapView.bearing,
          duration: 900,
        });
      },
      (error) => {
        setIsLocating(false);
        switch (error.code) {
          case 1:
            setLocationError("Location denied. Allow access in browser settings.");
            break;
          case 2:
            setLocationError("Could not determine your location.");
            break;
          case 3:
            setLocationError("Location request timed out. Try again.");
            break;
          default:
            setLocationError("Could not access your location.");
        }
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 },
    );
  }

  async function handleSignOut() {
    setSignOutError("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      if (error) throw error;
      router.replace("/");
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    }
  }

  return (
    <main
      className={
        mapFocused ? "discovery-shell map-exploring" : "discovery-shell"
      }
    >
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
        {viewpoints.map((viewpoint) => {
          const isSelected = selected.id === viewpoint.id;
          const feature = getViewpointFeature(viewpoint.tags);
          const FeatureIcon = viewpointFeatureIcons[feature];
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
                aria-label={`View ${viewpoint.name} (${feature})`}
                className={isSelected ? "map-marker selected" : "map-marker"}
                onClick={(event) => event.stopPropagation()}
                title={viewpoint.name}
                type="button"
              >
                <FeatureIcon aria-hidden="true" size={17} />
              </button>
            </Marker>
          );
        })}
        <div className="map-navigation">
          <NavigationControl showCompass={false} visualizePitch />
        </div>
      </BaseMap>

      <header
        className={mapFocused ? "map-topbar is-exploring" : "map-topbar"}
      >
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
        <nav aria-label="Map views" className="map-view-tabs">
          <button
            aria-pressed={!mapFocused}
            className={!mapFocused ? "map-view-tab active" : "map-view-tab"}
            onClick={() => {
              setMapFocused(false);
              setListOpen(true);
            }}
            type="button"
          >
            <ListFilter aria-hidden="true" size={15} />
            Catalog
          </button>
          <button
            aria-pressed={mapFocused}
            className={mapFocused ? "map-view-tab active" : "map-view-tab"}
            onClick={() => {
              setMapFocused(true);
              setListOpen(false);
              setFiltersOpen(false);
            }}
            type="button"
          >
            <Compass aria-hidden="true" size={15} />
            Explore
          </button>
        </nav>
        <div className="map-search">
          <Search aria-hidden="true" size={17} />
          <input
            aria-label="Search places"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search viewpoints…"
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
          {auth.status === "signed-in" ? (
            <button
              aria-label="Sign out"
              className="profile-chip"
              onClick={handleSignOut}
              type="button"
            >
              <span className="profile-avatar">
                {(auth.user.email?.[0] ?? "U").toUpperCase()}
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
          aria-label="Open places list"
          aria-expanded={listOpen}
          className="mobile-list-toggle"
          onClick={() => setListOpen(!listOpen)}
          type="button"
        >
          {listOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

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
            <p className="eyebrow">Viewpoint catalog</p>
            <h1>Lawrence, Kansas</h1>
          </div>
        </div>
        <p className="panel-subtitle">
          Browse places and viewpoints shared by the local community.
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
          {visibleViewpoints.length === 0 ? (
            <div className="empty-search" role="status" aria-live="polite">
              <Search size={18} />
              <p>No places match that search.</p>
              <button type="button" onClick={() => setSearch("")}>
                Clear search
              </button>
            </div>
          ) : (
            visibleViewpoints.map((viewpoint) => {
              const feature = getViewpointFeature(viewpoint.tags);
              const FeatureIcon = viewpointFeatureIcons[feature];
              return (
                <button
                  aria-label={`${viewpoint.name}, ${feature}, ${
                    viewpoint.area.split(" · ")[0]
                  }`}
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
                  <span aria-hidden="true" className="place-index">
                    <FeatureIcon size={15} />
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
              );
            })
          )}
        </div>

        <button
          className="panel-footer-button"
          onClick={() => {
            setMapFocused(true);
            setListOpen(false);
          }}
          type="button"
        >
          <Compass aria-hidden="true" size={15} />
          <span>Explore the map</span>
        </button>
      </aside>

      <section
        aria-label={`Selected viewpoint: ${selected.name}`}
        className={listOpen ? "selected-card mobile-hidden" : "selected-card"}
      >
        <div
          aria-hidden="true"
          className={
            selectedIsVideo
              ? "selected-image selected-video"
              : "selected-image"
          }
          style={
            selectedIsVideo
              ? undefined
              : { backgroundImage: `url("${selected.image}")` }
          }
        >
          {selectedIsVideo && (
            <span className="selected-video-mark">
              <Video aria-hidden="true" size={21} />
            </span>
          )}
          <span className="image-tag">
            <Compass size={13} />
            Worth the detour
          </span>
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
          aria-label={
            isLocating ? "Finding your location" : "Center map on my location"
          }
          className="icon-button locate-button"
          disabled={isLocating}
          onClick={centerOnUserLocation}
          title="Center map on my location"
          type="button"
        >
          <Crosshair size={17} />
        </button>
      </div>
      {locationError && (
        <div className="location-error" role="alert">
          <span>{locationError}</span>
          <button
            aria-label="Dismiss location notification"
            onClick={() => setLocationError("")}
            type="button"
          >
            <X aria-hidden="true" size={15} />
          </button>
        </div>
      )}

      <div className="map-caption">
        <ListFilter aria-hidden="true" size={13} />
        <span>Small finds, close to home</span>
      </div>
    </main>
  );
}
