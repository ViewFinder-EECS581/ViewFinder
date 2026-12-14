/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/base-map.tsx
 * Description: Wraps the MapLibre map component with the app's two basemaps (street and satellite), optional 3D buildings, and caller-supplied layers.
 * Inputs: Props for center, zoom, pitch, bearing, map ref, children, accessible label and description, basemap choice, and error and click callbacks.
 * Outputs: Renders a full-size MapLibre Map with the chosen style, the building layer on street maps, and forwards events to the caller.
 * Author: Aiman Boullaouz
 * Collaborators: Alice Mungamuri, Lily Tran, Zain Cheema
 * Other sources: Claude Code (AI assistant), React documentation, MapLibre GL JS and react-map-gl documentation
 * Creation date: 2026-11-05
 */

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
// Block: map error type, adding the id of the failing source when MapLibre reports it.
export type MapErrorEvent = Parameters<NonNullable<MapProps["onError"]>>[0] & {
  sourceId?: string;
};

// Block: street basemap style URL, from an env override or the OpenFreeMap Liberty style.
const streetStyle =
  // Env var lets a deployment swap the street style without a code change.
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ??
  "https://tiles.openfreemap.org/styles/liberty";

// Block: id of the satellite raster source, so other code can recognise it in error events.
export const SATELLITE_SOURCE_ID = "eox-s2cloudless";

// EOX Sentinel-2 cloudless 2016 (CC BY 4.0). See "Basemaps" in README.md.
// Block: MapLibre style object for the satellite basemap, made of one raster layer and no buildings.
const satelliteStyle: StyleSpecification = {
  // MapLibre style spec version 8, the format the library expects for style objects.
  version: 8,
  // Same glyphs as the Liberty style, so symbol layers (cluster counts) render.
  // Glyph URL serves the font files that symbol layers such as cluster counts need to draw text.
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  // Block: raster source for the EOX Sentinel-2 tiles, using a 256 pixel web mercator tile grid.
  sources: {
    // Source keyed by the shared id so the satellite layer can reference it by name.
    [SATELLITE_SOURCE_ID]: {
      // Tells MapLibre this source is pre-rendered image tiles rather than vector data.
      type: "raster",
      // WMTS URL template; MapLibre fills in z, y and x for each tile it needs.
      tiles: [
        "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg",
      ],
      // Standard 256 pixel tiles, matching the EOX tile grid.
      tileSize: 256,
      // Imagery ends at zoom 17; MapLibre scales the last tiles up beyond that instead of requesting more.
      maxzoom: 17,
      // Attribution shown on the map, required by the CC BY 4.0 license of the imagery.
      attribution:
        '<a href="https://s2maps.eu" target="_blank" rel="noopener noreferrer">Sentinel-2 cloudless - https://s2maps.eu</a> by <a href="https://eox.at" target="_blank" rel="noopener noreferrer">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016)',
    },
  },
  // Block: single raster layer that draws the satellite source across the whole map.
  layers: [
    {
      // Layer id used to refer to this layer in the style.
      id: "satellite-imagery",
      // Draws the source as a raster image layer.
      type: "raster",
      // Points the layer at the satellite source defined above.
      source: SATELLITE_SOURCE_ID,
    },
  ],
};

// Block: 3D building extrusion layer read from the openmaptiles vector source of the street style.
const buildingLayer: LayerProps = {
  // Unique layer id for the 3D buildings.
  id: "viewfinder-3d-buildings",
  // Extrusion draws each building as a 3D block, with its height taken from the tile data.
  type: "fill-extrusion",
  // Uses the openmaptiles vector source that only the street style provides.
  source: "openmaptiles",
  // Selects the building layer inside that vector source.
  "source-layer": "building",
  // Buildings only appear from zoom 13 so the map stays light when zoomed out.
  minzoom: 13,
  // Keeps only Polygon features, skipping any point or line geometry in the building layer.
  filter: ["==", ["geometry-type"], "Polygon"] as FilterSpecification,
  // Block: paint rules for colour, height, base and opacity of the extruded buildings.
  paint: {
    // Flat warm grey colour for building walls.
    "fill-extrusion-color": "#c7c9bd",
    // Height interpolates from 0 at zoom 13 to the full building height at zoom 15.
    "fill-extrusion-height": [
      "interpolate",
      ["linear"],
      ["zoom"],
      13,
      0,
      15,
      // Uses the render height from the tile if present, then the plain height, otherwise 0 metres.
      ["coalesce", ["get", "render_height"], ["get", "height"], 0],
    ],
    // Base height so buildings on raised ground start at their minimum height rather than sea level.
    "fill-extrusion-base": [
      "coalesce",
      ["get", "render_min_height"],
      ["get", "min_height"],
      0,
    ],
    // Slightly see-through so labels and terrain still show through the buildings.
    "fill-extrusion-opacity": 0.72,
  },
};

// Block: props for BaseMap, the shared map wrapper that every map screen uses.
type BaseMapProps = {
  // Initial map centre; longitude comes first, matching GeoJSON and MapLibre order.
  center: { longitude: number; latitude: number };
  // Initial zoom level when the map first mounts.
  zoom: number;
  // Optional camera tilt in degrees; the default is set in the component below.
  pitch?: number;
  // Optional compass rotation in degrees.
  bearing?: number;
  // Ref forwarded to the MapLibre map so parent screens can call map methods.
  mapRef?: Ref<MapRef>;
  // Extra MapLibre layers and markers rendered inside the map.
  children?: ReactNode;
  // Accessible name given to the map canvas when the caller does not provide one.
  label?: string;
  // Optional longer text written to the canvas as aria-description once the map loads.
  description?: string;
  // Which look to show: the street vector map or satellite imagery.
  basemap?: Basemap;
  // Callback for tile and style errors, with the failing source id when MapLibre reports it.
  onError?: (event: MapErrorEvent) => void;
  // Callback for left clicks on the map, receiving the clicked point and any features under it.
  onClick?: (event: MapLayerMouseEvent) => void;
  // Callback for right clicks on the map.
  onContextMenu?: (event: MapLayerMouseEvent) => void;
};

// Block: renders the MapLibre map with the chosen basemap, 3D buildings and the caller's child layers.
export function BaseMap({
  center,
  zoom,
  // Default tilt of 55 degrees gives the 3D look of the map.
  pitch = 55,
  // Slight rotation so the default view is not pointing due north.
  bearing = -18,
  mapRef,
  children,
  // Default accessible label for the map when the caller gives none.
  label = "Interactive map",
  description,
  // Street is the default basemap unless the caller asks for satellite.
  basemap = "street",
  onError,
  onClick,
  onContextMenu,
}: BaseMapProps) {
  // Block: JSX for the MapLibre Map with every prop passed through.
  return (
    <Map
      ref={mapRef}
      locale={{ "Map.Title": label }}
      // Sets the starting camera from center, zoom, pitch and bearing; react-map-gl uses it only on mount.
      initialViewState={{ ...center, zoom, pitch, bearing }}
      // Swaps between the satellite and street style objects based on the basemap choice.
      mapStyle={basemap === "satellite" ? satelliteStyle : streetStyle}
      onClick={onClick}
      onError={onError}
      onContextMenu={onContextMenu}
      // Block: runs when the map has loaded and copies the description onto the canvas for screen readers.
      onLoad={(event) => {
        // Writes the description onto the canvas element, which the map component does not set itself.
        if (description) event.target.getCanvas().setAttribute("aria-description", description);
      }}
      // Caps the tilt at 65 degrees so the camera cannot flip past the horizon.
      maxPitch={65}
      // Stops users zooming out past zoom 3.
      minZoom={3}
      // Reuses one underlying WebGL map when the component remounts, saving setup time.
      reuseMaps
      // Loads the MapLibre worker from the public folder, since the bundler cannot provide it on its own.
      workerUrl="/maplibre-gl-worker.mjs"
      // Makes the map fill its container edge to edge.
      style={{ position: "absolute", inset: 0 }}
    >
      {/* The buildings source ("openmaptiles") exists only in the street style. */}
      {basemap === "street" && <Layer {...buildingLayer} />}
      {/* Caller layers are rendered last so they sit above the base layers. */}
      {children}
    </Map>
  );
}
