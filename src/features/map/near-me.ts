// Relative import (not "@/…") so Vitest can resolve it without a path-alias config.
import {
    LATITUDE_MAX,
    LATITUDE_MIN,
    LONGITUDE_MAX,
    LONGITUDE_MIN,
  } from "../../lib/validation/viewpoint";
  
  export const RADIUS_MIN_MILES = 5;
  export const RADIUS_MAX_MILES = 25;
  export const RADIUS_DEFAULT_MILES = 15;
  
  const EARTH_RADIUS_MILES = 3958.8;
  
  export type Coordinates = { latitude: number; longitude: number };
  
  /** Straight-line (great-circle) distance using the haversine formula. */
  export function distanceInMiles(from: Coordinates, to: Coordinates): number {
    const radians = (degrees: number) => (degrees * Math.PI) / 180;
    const latitudeDelta = radians(to.latitude - from.latitude);
    const longitudeDelta = radians(to.longitude - from.longitude);
    const a =
      Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(radians(from.latitude)) *
        Math.cos(radians(to.latitude)) *
        Math.sin(longitudeDelta / 2) ** 2;
    // Clamp so rounding error near antipodal points cannot produce NaN.
    return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  
  /**
   * Keeps the places within the radius, nearest first. Pass in the list that has
   * already been through search and filters so that they all apply together.
   */
  export function findNearby<T extends Coordinates>(
    places: readonly T[],
    origin: Coordinates,
    radiusMiles: number,
  ): (T & { distanceMiles: number })[] {
    return places
      .map((place) => ({ ...place, distanceMiles: distanceInMiles(origin, place) }))
      .filter((place) => place.distanceMiles <= radiusMiles)
      .sort((a, b) => a.distanceMiles - b.distanceMiles);
  }
  
  function parseCoordinate(text: string, min: number, max: number): number | null {
    // Number("") is 0, which would silently pass as a real coordinate.
    if (text.trim() === "") return null;
    const value = Number(text);
    return Number.isFinite(value) && value >= min && value <= max ? value : null;
  }
  
  export function parseCoordinates(
    latitudeText: string,
    longitudeText: string,
  ): { ok: true; value: Coordinates } | { ok: false; error: string } {
    const latitude = parseCoordinate(latitudeText, LATITUDE_MIN, LATITUDE_MAX);
    if (latitude === null) {
      return { ok: false, error: "Enter a latitude between -90 and 90." };
    }
    const longitude = parseCoordinate(longitudeText, LONGITUDE_MIN, LONGITUDE_MAX);
    if (longitude === null) {
      return { ok: false, error: "Enter a longitude between -180 and 180." };
    }
    return { ok: true, value: { latitude, longitude } };
  }
  
  export function formatMiles(miles: number): string {
    return miles < 0.1 ? "<0.1 mi" : `${miles.toFixed(1)} mi`;
  }

  export function geolocationErrorMessage(code: number): string {
    switch (code) {
      case 1:
        return "Location permission is required to use your location. Allow it in your browser settings, or enter coordinates.";
      case 2:
        return "Your device couldn't determine your location. Check its location services, or enter coordinates.";
      case 3:
        return "The location request timed out. Try again, or enter coordinates.";
      default:
        return "Couldn't get your location. Try again, or enter coordinates.";
    }
  }