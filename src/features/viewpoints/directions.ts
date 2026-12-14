/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/directions.ts
 * Description: Chooses Apple Maps or Google Maps for directions based on the device and builds the matching driving directions URL.
 * Inputs: Device info (userAgent, platform, maxTouchPoints) and a latitude and longitude pair.
 * Outputs: Returns a directions URL string; throws for non-finite coordinates. Reads navigator when no device is passed.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), GitHub Copilot
 * Creation date: 2026-11-19
 */

// Block: The three navigator fields needed to pick a maps app, passed in so tests can fake them
export type DirectionsDevice = {
  // User agent string, checked for iPhone, iPad, iPod and Mac
  userAgent: string;
  // Platform string, used to catch iPads that report a Mac platform
  platform: string;
  // Touch point count, which tells a real Mac from an iPad in desktop mode
  maxTouchPoints: number;
};

// Block: True for Apple devices by user agent, or by a Mac platform with touch points (iPadOS)
export function isAppleDevice(device: DirectionsDevice): boolean {
  // Lowercase the user agent so the match is case-insensitive
  const userAgent = device.userAgent.toLowerCase();
  // Lowercase the platform string for the same reason
  const platform = device.platform.toLowerCase();

  return (
    // iPhone, iPad, iPod or any Mac user agent counts as Apple
    /iphone|ipad|ipod|mac/.test(userAgent) ||
    // Newer iPads report a Mac platform with touch input, so they are detected here too
    (platform.includes("mac") && device.maxTouchPoints > 1)
  );
}

// Block: Reads the browser navigator fields, or returns blanks on the server where none exist
export function getDirectionsDevice(): DirectionsDevice {
  // During server rendering there is no navigator; blank values match no Apple check
  if (typeof navigator === "undefined") {
    // Empty fields make isAppleDevice return false, so Google Maps is the default
    return { userAgent: "", platform: "", maxTouchPoints: 0 };
  }

  // Copy the three navigator fields the check reads
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  };
}

// Block: Builds the maps link for a point, using Apple Maps or Google Maps
export function buildDirectionsUrl(
  latitude: number,
  longitude: number,
  appleDevice: boolean,
): string {
  // Reject NaN and Infinity coordinates so a broken directions link is never produced
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    // Callers must pass a real point; this throw signals a programming error, not user input
    throw new Error("Directions require a valid latitude and longitude.");
  }

  // Apple Maps link: daddr sets the destination and dirflg=d asks for driving directions
  if (appleDevice) {
    // The destination is URL-encoded as one lat,lng value
    return `https://maps.apple.com/?daddr=${encodeURIComponent(`${latitude},${longitude}`)}&dirflg=d`;
  }

  // Google Maps directions link with the point as destination and driving as the travel mode
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}&travelmode=driving`;
}

// Block: Returns the directions link for the given device, defaulting to the real browser
export function getDirectionsUrl(
  latitude: number,
  longitude: number,
  device: DirectionsDevice = getDirectionsDevice(),
): string {
  // Route through isAppleDevice so the Apple or Google link is chosen from the device fields
  return buildDirectionsUrl(latitude, longitude, isAppleDevice(device));
}
