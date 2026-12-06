import { describe, expect, it } from "vitest";
import {
  distanceInMiles,
  findNearby,
  formatMiles,
  geolocationErrorMessage,
  parseCoordinates,
} from "./near-me";

describe("distanceInMiles", () => {
  it("returns zero for the same point", () => {
    expect(distanceInMiles({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 })).toBe(0);
  });

  it("calculates a known distance along the equator", () => {
    expect(distanceInMiles({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(
      69.0941,
      3,
    );
  });

  it("handles opposite poles and antimeridian crossing", () => {
    expect(distanceInMiles({ latitude: 90, longitude: 0 }, { latitude: -90, longitude: 0 })).toBeCloseTo(
      Math.PI * 3958.8,
      8,
    );
    expect(
      distanceInMiles({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 }),
    ).toBeCloseTo(69.0941, 3);
  });
});

describe("findNearby", () => {
  const origin = { latitude: 0, longitude: 0 };
  const oneDegreeEast = { latitude: 0, longitude: 1, name: "one degree" };
  const halfDegreeEast = { latitude: 0, longitude: 0.5, name: "half degree" };

  it("includes places exactly at the radius and sorts nearest first", () => {
    const places = [oneDegreeEast, halfDegreeEast, { ...origin, name: "origin" }];
    const result = findNearby(places, origin, distanceInMiles(origin, oneDegreeEast));

    expect(result.map(({ name }) => name)).toEqual(["origin", "half degree", "one degree"]);
    expect(result[2].distanceMiles).toBeCloseTo(distanceInMiles(origin, oneDegreeEast), 10);
  });

  it("excludes places beyond the radius without mutating the input", () => {
    const places = [oneDegreeEast, halfDegreeEast];
    const originalOrder = [...places];
    const result = findNearby(places, origin, distanceInMiles(origin, halfDegreeEast));

    expect(result.map(({ name }) => name)).toEqual(["half degree"]);
    expect(places).toEqual(originalOrder);
  });

  it("returns no places for an invalid radius", () => {
    expect(findNearby([oneDegreeEast], origin, Number.NaN)).toEqual([]);
  });
});

describe("parseCoordinates", () => {
  it("accepts inclusive geographic limits and trims whitespace", () => {
    expect(parseCoordinates(" -90 ", "-180")).toEqual({
      ok: true,
      value: { latitude: -90, longitude: -180 },
    });
    expect(parseCoordinates("90", "180")).toEqual({
      ok: true,
      value: { latitude: 90, longitude: 180 },
    });
  });

  it.each(["", "   ", "north", "NaN", "Infinity", "-90.001", "90.001"])(
    "rejects invalid latitude %j",
    (latitude) => {
      expect(parseCoordinates(latitude, "0")).toEqual({
        ok: false,
        error: "Enter a latitude between -90 and 90.",
      });
    },
  );

  it.each(["", "   ", "west", "NaN", "Infinity", "-180.001", "180.001"])(
    "rejects invalid longitude %j",
    (longitude) => {
      expect(parseCoordinates("0", longitude)).toEqual({
        ok: false,
        error: "Enter a longitude between -180 and 180.",
      });
    },
  );
});

describe("formatMiles", () => {
  it("uses the small-distance label below 0.1 miles", () => {
    expect(formatMiles(0)).toBe("<0.1 mi");
    expect(formatMiles(0.0999)).toBe("<0.1 mi");
  });

  it("formats 0.1 miles and larger to one decimal place", () => {
    expect(formatMiles(0.1)).toBe("0.1 mi");
    expect(formatMiles(1.26)).toBe("1.3 mi");
  });
});

describe("geolocationErrorMessage", () => {
  it.each([
    [1, "Allow it in your browser settings"],
    [2, "Check its location services"],
    [3, "request timed out"],
    [99, "Couldn't get your location"],
  ])("returns an actionable message for error code %i", (code, message) => {
    expect(geolocationErrorMessage(code)).toContain(message);
  });
});
