import { describe, expect, it } from "vitest";
import { mockViewpoints } from "./mock-viewpoints";
import { getAllViewpoints, mapViewpointRow } from "./viewpoint-store";

describe("viewpoint database mapping", () => {
  it("maps stored metadata and rich text into a displayable viewpoint", () => {
    const viewpoint = mapViewpointRow(
      {
        id: "shared-view",
        user_id: "user-1",
        title: "Riverside overlook",
        area: "Uploaded viewpoint",
        latitude: 38.98,
        longitude: -95.24,
        description: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "A quiet place to pause." }],
            },
          ],
        },
        description_text: "A quiet place to pause.",
        image_url: "https://example.test/photo.webp",
        media_path: "user-1/photo.webp",
        photo_name: "photo.webp",
        creator: null,
        captured_at: null,
        created_at: "2026-03-01T12:00:00.000Z",
      },
      "https://example.test/photo.webp",
    );

    expect(viewpoint).toMatchObject({
      id: "shared-view",
      name: "Riverside overlook",
      latitude: 38.98,
      longitude: -95.24,
      note: "A quiet place to pause.",
      mediaType: "image",
      image: "https://example.test/photo.webp",
      photoPath: "user-1/photo.webp",
      photoName: "photo.webp",
      userId: "user-1",
    });
  });

  it("uses a persisted copy instead of showing the same mock viewpoint twice", () => {
    const mock = mockViewpoints[0];
    const submitted = mapViewpointRow(
      {
        id: "seeded-view",
        user_id: "seed-user",
        title: mock.name,
        area: mock.area,
        latitude: mock.latitude,
        longitude: mock.longitude,
        description: { type: "doc", content: [] },
        description_text: mock.note,
        image_url: "https://example.test/seeded-photo.jpg",
        media_path: "seed-user/seeded-view.jpg",
        photo_name: "seeded-photo.jpg",
        creator: "ViewFinder Sample Collection",
        captured_at: null,
        created_at: "2026-03-01T12:00:00.000Z",
      },
      "https://example.test/seeded-photo.jpg",
    );

    const viewpoints = getAllViewpoints([submitted]);
    const matching = viewpoints.filter(
      (viewpoint) =>
        viewpoint.name === mock.name &&
        viewpoint.latitude === mock.latitude &&
        viewpoint.longitude === mock.longitude,
    );

    expect(matching).toHaveLength(1);
    expect(matching[0]).toMatchObject({
      id: "seeded-view",
      image: "https://example.test/seeded-photo.jpg",
    });
    expect(viewpoints).toHaveLength(mockViewpoints.length);
  });
  it("keeps the cover first when only added photos have rows", () => {
    const viewpoint = mapViewpointRow(
      {
        id: "shared-view",
        user_id: "user-1",
        title: "Riverside overlook",
        area: "Uploaded viewpoint",
        latitude: 38.98,
        longitude: -95.24,
        description: { type: "doc", content: [] },
        description_text: "",
        image_url: "https://example.test/cover.webp",
        media_path: "user-1/cover.webp",
        photo_name: "cover.webp",
        creator: null,
        captured_at: null,
        created_at: "2026-03-01T12:00:00.000Z",
        images: [{ image_url: "https://example.test/added.webp", position: 1 }],
      },
      "https://example.test/cover.webp",
    );

    expect(viewpoint.images).toEqual([
      "https://example.test/cover.webp",
      "https://example.test/added.webp",
    ]);
  });

  it("sanitizes stored rich text before rendering", () => {
    const viewpoint = mapViewpointRow(
      {
        id: "unsafe-view",
        user_id: "user-1",
        title: "Safe text",
        area: "Uploaded viewpoint",
        latitude: 38.98,
        longitude: -95.24,
        description: {
          type: "doc",
          content: [
            { type: "script", content: [{ type: "text", text: "bad" }] },
            { type: "paragraph", content: [{ type: "text", text: "safe" }] },
          ],
        },
        description_text: "safe",
        image_url: "https://example.test/photo.webp",
        media_path: "user-1/photo.webp",
        photo_name: "photo.webp",
        creator: null,
        captured_at: null,
        created_at: "2026-03-01T12:00:00.000Z",
      },
      "https://example.test/photo.webp",
    );

    expect(viewpoint.note).toBe("safe");
  });

  it.each(["clip.mp4", "clip.webm"])(
    "marks %s as video media",
    (photoName) => {
      const viewpoint = mapViewpointRow(
        {
          id: "video-view",
          user_id: "user-1",
          title: "Riverside in motion",
          area: "Uploaded viewpoint",
          latitude: 38.98,
          longitude: -95.24,
          description: { type: "doc", content: [] },
          description_text: "",
          image_url: "https://example.test/clip",
          media_path: `user-1/${photoName}`,
          photo_name: photoName,
          creator: null,
          captured_at: null,
          created_at: "2026-03-01T12:00:00.000Z",
        },
        "https://example.test/clip",
      );

      expect(viewpoint.mediaType).toBe("video");
    },
  );
});
