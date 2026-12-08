import { describe, expect, it } from "vitest";
import type { SubmittedViewpoint } from "@/lib/viewpoint-store";
import {
  buildPublicProfiles,
  getCreatorProfileSlug,
  normalizeProfileSlug,
} from "./profile-model";

function viewpoint(id: string, creator: string): SubmittedViewpoint {
  return {
    id,
    userId: `user-${id}`,
    name: id,
    area: "Lawrence",
    latitude: 38,
    longitude: -95,
    note: "",
    image: "https://example.test/photo.jpg",
    mediaType: "image",
    photoName: "photo.jpg",
    photoPath: `user-${id}/photo.jpg`,
    description: { type: "doc", content: [] },
    createdAt: "2026-03-01T12:00:00.000Z",
    creator,
  };
}

describe("public profile model", () => {
  it("normalizes creator names into stable URL slugs", () => {
    expect(normalizeProfileSlug("Zain %26 Cheema")).toBe("zain-cheema");
    expect(getCreatorProfileSlug("  Alex   Rivera ")).toBe("alex-rivera");
  });

  it("groups creator viewpoints and counts their photos", () => {
    const profiles = buildPublicProfiles([
      viewpoint("one", "Alex Rivera"),
      viewpoint("two", "Alex Rivera"),
      viewpoint("three", "Sam Lee"),
    ]);

    expect(profiles).toHaveLength(2);
    expect(profiles.find((profile) => profile.slug === "alex-rivera")).toMatchObject({
      name: "Alex Rivera",
      photoCount: 2,
      favoriteCount: 0,
      viewpoints: [{ id: "one" }, { id: "two" }],
    });
  });

  it("omits viewpoints without a public creator name", () => {
    expect(buildPublicProfiles([
      { ...viewpoint("anonymous", "Alex"), creator: undefined },
    ])).toEqual([]);
  });
});
