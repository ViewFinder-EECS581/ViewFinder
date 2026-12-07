import { describe, expect, it } from "vitest";
import { mockViewpoints } from "../../lib/mock-viewpoints";
import {
  filterViewpointsByLightingAstronomy,
  suggestLightingAstronomyCategories,
} from "./lighting-astronomy-filter";

describe("lighting and astronomy viewpoint filters", () => {
  it("returns all viewpoints when no category is selected", () => {
    expect(filterViewpointsByLightingAstronomy(mockViewpoints, [])).toEqual(
      mockViewpoints,
    );
  });

  it("matches any selected category and excludes untagged viewpoints", () => {
    const results = filterViewpointsByLightingAstronomy(mockViewpoints, [
      "dark-sky",
      "city-lights",
    ]);

    expect(results.map((viewpoint) => viewpoint.id)).toEqual([
      "massachusetts-street",
      "prairie-park",
      "clinton-state-park",
    ]);
  });

  it("suggests matching categories from description keywords", () => {
    expect(
      suggestLightingAstronomyCategories(
        "A quiet spot for sunrise, the Perseids, and city lights.",
      ),
    ).toEqual(["sunrise", "dark-sky", "seasonal-events", "city-lights"]);
  });

  it("does not suggest categories when the description has no matching terms", () => {
    expect(suggestLightingAstronomyCategories("A quiet place by the river.")).toEqual(
      [],
    );
  });
});
