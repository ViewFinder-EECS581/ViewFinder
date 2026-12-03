import { describe, expect, it } from "vitest";
import { isVideoMediaUrl } from "./detail-model";

describe("viewpoint media type", () => {
  it("recognizes MP4 and WebM paths, including URLs with query strings", () => {
    expect(isVideoMediaUrl("https://storage.example/viewpoints/clip.mp4?token=abc")).toBe(true);
    expect(isVideoMediaUrl("/viewpoints/clip.WEBM")).toBe(true);
    expect(isVideoMediaUrl("https://storage.example/viewpoints/photo.webp")).toBe(false);
  });
});
