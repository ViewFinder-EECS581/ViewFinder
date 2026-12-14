/*
 * Program: EECS 581 Project - ViewFinder
 * File: scripts/copy-maplibre-worker.mjs
 * Description: Build helper that copies the maplibre-gl worker script from node_modules into the public folder so the browser can load it.
 * Inputs: Reads node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs relative to the project root.
 * Outputs: Writes public/maplibre-gl-worker.mjs, creating the public folder if needed; returns nothing.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), MapLibre GL JS and react-map-gl documentation
 * Creation date: 2026-11-05
 */

import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Block: project root is two levels above this script, so paths resolve the same from any directory
const root = dirname(dirname(fileURLToPath(import.meta.url)));
// Block: source is the worker file shipped inside the installed maplibre-gl package
const source = join(
  root,
  "node_modules",
  "maplibre-gl",
  "dist",
  "maplibre-gl-worker.mjs",
);
// Block: destination is in public, so Next serves the worker as a static file at its root URL
const destination = join(root, "public", "maplibre-gl-worker.mjs");

// Creates the public folder if it is not there yet, so the copy cannot fail on a fresh clone
mkdirSync(dirname(destination), { recursive: true });
// Copies the worker over, overwriting any older copy left by a previous install
copyFileSync(source, destination);
