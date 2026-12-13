import { describe, expect, it } from "vitest";
import { mockViewpoints } from "../../lib/mock-viewpoints";
import { sortViewpoints } from "./sort-viewpoints";

const places = [
  { ...mockViewpoints[0], distanceMiles: 3, createdAt: "2026-01-01", averageRating: 4, reviewCount: 2 },
  { ...mockViewpoints[1], distanceMiles: 1, createdAt: "2026-02-01", averageRating: 5, reviewCount: 1 },
  { ...mockViewpoints[2], distanceMiles: 2 },
];
describe("sortViewpoints", () => {
  it("sorts by distance without mutating input", () => {
    expect(sortViewpoints(places, "distance").map(p => p.id)).toEqual([places[1].id, places[2].id, places[0].id]);
    expect(places[0].distanceMiles).toBe(3);
  });
  it("sorts newest submissions before undated mock data", () => {
    expect(sortViewpoints(places, "newest").map(p => p.id)).toEqual([places[1].id, places[0].id, places[2].id]);
  });
  it("sorts rated places before unrated places", () => {
    expect(sortViewpoints(places, "rating").map(p => p.id)).toEqual([places[1].id, places[0].id, places[2].id]);
  });
});
