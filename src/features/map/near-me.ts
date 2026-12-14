/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/near-me.ts
 * Description: Holds the Near Me radius settings and the geographic helpers: haversine distance, nearby filtering, coordinate parsing and display text.
 * Inputs: Coordinate pairs, radius values in miles, and coordinate text typed by the user or returned by the browser.
 * Outputs: Returns distances, filtered and sorted places, parsed coordinates or error messages, and formatted labels.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-12-03
 */

// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import {
    LATITUDE_MAX,
    LATITUDE_MIN,
    LONGITUDE_MAX,
    LONGITUDE_MIN,
  } from "../../lib/validation/viewpoint";
  
  // Block: radius limits and default in miles for the Near Me slider.
  export const RADIUS_MIN_MILES = 5;
  // Upper bound on the radius, which keeps searches to the local area.
  export const RADIUS_MAX_MILES = 25;
  // Radius used when a search starts, before the user moves the slider.
  export const RADIUS_DEFAULT_MILES = 15;
  
  // Mean Earth radius in miles, used to turn the central angle into a distance.
  const EARTH_RADIUS_MILES = 3958.8;
  
  export type Coordinates = { latitude: number; longitude: number };
  
  /** Straight-line (great-circle) distance using the haversine formula. */
  // Block: great-circle distance in miles between two points, using the haversine formula.
  export function distanceInMiles(from: Coordinates, to: Coordinates): number {
    // Converts degrees to radians, which the trigonometry functions need.
    const radians = (degrees: number) => (degrees * Math.PI) / 180;
    // Latitude difference in radians.
    const latitudeDelta = radians(to.latitude - from.latitude);
    // Longitude difference in radians.
    const longitudeDelta = radians(to.longitude - from.longitude);
    // Haversine term: the squared half-chord length between the two points.
    const a =
      // Latitude part of the haversine term.
      Math.sin(latitudeDelta / 2) ** 2 +
      // Longitude part is scaled by both latitudes' cosines, which accounts for meridians converging.
      Math.cos(radians(from.latitude)) *
        Math.cos(radians(to.latitude)) *
        Math.sin(longitudeDelta / 2) ** 2;
    // Clamp so rounding error near antipodal points cannot produce NaN.
    // Turns the haversine term into a central angle, then multiplies by the radius to get miles.
    return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  
  /**
   * Keeps the places within the radius, nearest first. Pass in the list that has
   * already been through search and filters so that they all apply together.
   */
  // Block: keeps the places inside the radius, nearest first, and adds a distanceMiles field.
  export function findNearby<T extends Coordinates>(
    // Input list; each place must carry latitude and longitude.
    places: readonly T[],
    // Point to measure distances from.
    origin: Coordinates,
    // Largest distance to keep, in miles.
    radiusMiles: number,
  ): (T & { distanceMiles: number })[] {
    return places
      // Adds distanceMiles to a copy of each place, so the input objects are left untouched.
      .map((place) => ({ ...place, distanceMiles: distanceInMiles(origin, place) }))
      // Drops places outside the radius; the comparison includes places exactly on the edge.
      .filter((place) => place.distanceMiles <= radiusMiles)
      // Sorts by distance so the nearest place comes first.
      .sort((a, b) => a.distanceMiles - b.distanceMiles);
  }
  
  // Block: parses one coordinate string and checks that it falls inside the allowed range.
  function parseCoordinate(text: string, min: number, max: number): number | null {
    // Number("") is 0, which would silently pass as a real coordinate.
    // Blank input is rejected before conversion, since Number of an empty string is 0.
    if (text.trim() === "") return null;
    // Converts the text to a number; non-numeric text becomes NaN.
    const value = Number(text);
    // Accepts only finite numbers inside the min and max bounds, otherwise returns null.
    return Number.isFinite(value) && value >= min && value <= max ? value : null;
  }
  
  // Block: parses a latitude and longitude pair into coordinates or a user-facing error.
  export function parseCoordinates(
    latitudeText: string,
    longitudeText: string,
  ): { ok: true; value: Coordinates } | { ok: false; error: string } {
    // Parses latitude first and stops at the first bad value, so the message names the field.
    const latitude = parseCoordinate(latitudeText, LATITUDE_MIN, LATITUDE_MAX);
    // Returns the latitude error without checking longitude.
    if (latitude === null) {
      return { ok: false, error: "Enter a latitude between -90 and 90." };
    }
    // Parses longitude once latitude is known to be valid.
    const longitude = parseCoordinate(longitudeText, LONGITUDE_MIN, LONGITUDE_MAX);
    // Returns the longitude error with its own range text.
    if (longitude === null) {
      return { ok: false, error: "Enter a longitude between -180 and 180." };
    }
    // Both values are valid, so returns them in the success shape.
    return { ok: true, value: { latitude, longitude } };
  }
  
  // Block: formats a distance for display, with one decimal place or a floor label for tiny distances.
  export function formatMiles(miles: number): string {
    // Shows a floor label under a tenth of a mile; otherwise one decimal place.
    return miles < 0.1 ? "<0.1 mi" : `${miles.toFixed(1)} mi`;
  }

  // Block: maps a geolocation error code to a message that tells the user what to do next.
  export function geolocationErrorMessage(code: number): string {
    // Browser error codes: 1 is denied, 2 is unavailable and 3 is a timeout.
    switch (code) {
      // Code 1 means location permission was refused or blocked.
      case 1:
        return "Location permission is required to use your location. Allow it in your browser settings, or enter coordinates.";
      // Code 2 means the position is unavailable, such as location services being off.
      case 2:
        return "Your device couldn't determine your location. Check its location services, or enter coordinates.";
      // Code 3 means the lookup took too long.
      case 3:
        return "The location request timed out. Try again, or enter coordinates.";
      // Any other code gets a generic message that still offers the manual option.
      default:
        return "Couldn't get your location. Try again, or enter coordinates.";
    }
  }