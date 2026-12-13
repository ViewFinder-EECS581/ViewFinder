"use client";

import type { ReactNode, Ref } from "react";
import Map, {
  Layer,
  type LayerProps,
  type MapProps,
  type MapRef,
} from "react-map-gl/maplibre";
import type {
  FilterSpecification,
  MapLayerMouseEvent,
  StyleSpecification,
} from "maplibre-gl";

export type Basemap = "street" | "satellite";

// MapLibre adds the failing source's id to tile errors.
export type MapErrorEvent = Parameters<NonNullable<MapProps["onError"]>>[0] & {
  sourceId?: string;
};

const streetStyle =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ??
  "https://tiles.openfreemap.org/styles/liberty";

export const SATELLITE_SOURCE_ID = "eox-s2cloudless";

// EOX Sentinel-2 cloudless 2016 (CC BY 4.0). See "Basemaps" in README.md.
const satelliteStyle: StyleSpecification = {
  version: 8,
  // Same glyphs as the Liberty style, so symbol layers (cluster counts) render.
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    [SATELLITE_SOURCE_ID]: {
      type: "raster",
      tiles: [
        "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg",
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution:
        '<a href="https://s2maps.eu" target="_blank" rel="noopener noreferrer">Sentinel-2 cloudless - https://s2maps.eu</a> by <a href="https://eox.at" target="_blank" rel="noopener noreferrer">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016)',
    },
  },
  layers: [
    {
      id: "satellite-imagery",
      type: "raster",
      source: SATELLITE_SOURCE_ID,
    },
  ],
};

const buildingLayer: LayerProps = {
  id: "viewfinder-3d-buildings",
  type: "fill-extrusion",
  source: "openmaptiles",
  "source-layer": "building",
  minzoom: 13,
  filter: ["==", ["geometry-type"], "Polygon"] as FilterSpecification,
  paint: {
    "fill-extrusion-color": "#c7c9bd",
    "fill-extrusion-height": [
      "interpolate",
      ["linear"],
      ["zoom"],
      13,
      0,
      15,
      ["coalesce", ["get", "render_height"], ["get", "height"], 0],
    ],
    "fill-extrusion-base": [
      "coalesce",
      ["get", "render_min_height"],
      ["get", "min_height"],
      0,
    ],
    "fill-extrusion-opacity": 0.72,
  },
};

type BaseMapProps = {
  center: { longitude: number; latitude: number };
  zoom: number;
  pitch?: number;
  bearing?: number;
  mapRef?: Ref<MapRef>;
  children?: ReactNode;
  label?: string;
  description?: string;
  basemap?: Basemap;
  onError?: (event: MapErrorEvent) => void;
  onClick?: (event: MapLayerMouseEvent) => void;
  onContextMenu?: (event: MapLayerMouseEvent) => void;
};

export function BaseMap({
  center,
  zoom,
  pitch = 55,
  bearing = -18,
  mapRef,
  children,
  label = "Interactive map",
  description,
  basemap = "street",
  onError,
  onClick,
  onContextMenu,
}: BaseMapProps) {
  return (
    <Map
      ref={mapRef}
      locale={{ "Map.Title": label }}
      initialViewState={{ ...center, zoom, pitch, bearing }}
      mapStyle={basemap === "satellite" ? satelliteStyle : streetStyle}
      onClick={onClick}
      onError={onError}
      onContextMenu={onContextMenu}
      onLoad={(event) => {
        if (description) event.target.getCanvas().setAttribute("aria-description", description);
      }}
      maxPitch={65}
      minZoom={3}
      reuseMaps
      workerUrl="/maplibre-gl-worker.mjs"
      style={{ position: "absolute", inset: 0 }}
    >
      {/* The buildings source ("openmaptiles") exists only in the street style. */}
      {basemap === "street" && <Layer {...buildingLayer} />}
      {children}
    </Map>
  );
}
