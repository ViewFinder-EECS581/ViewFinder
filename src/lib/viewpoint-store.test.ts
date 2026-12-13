import { describe, expect, it } from "vitest";
import { mapViewpointRow } from "./viewpoint-store";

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
