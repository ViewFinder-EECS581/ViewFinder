import { describe, expect, it } from "vitest";
import { buildViewpointShareUrl, copyViewpointLink } from "./share-link";

const url = "https://viewfinder.example/viewpoints/abc";

function rejecting(name = "NotAllowedError") {
  return () => {
    const error = new Error("denied");
    error.name = name;
    return Promise.reject(error);
  };
}

describe("buildViewpointShareUrl", () => {
  it("builds the canonical viewpoint URL from the origin and id", () => {
    expect(buildViewpointShareUrl("http://localhost:3000", "burcham-park")).toBe(
      "http://localhost:3000/viewpoints/burcham-park",
    );
  });

  it("ignores a trailing slash on the origin", () => {
    expect(buildViewpointShareUrl("https://viewfinder.example/", "abc")).toBe(
      url,
    );
  });

  it("encodes ids with reserved characters", () => {
    expect(buildViewpointShareUrl("https://a.example", "a b/c#d?e")).toBe(
      "https://a.example/viewpoints/a%20b%2Fc%23d%3Fe",
    );
  });

  it("rejects an empty id or origin", () => {
    expect(() => buildViewpointShareUrl("https://a.example", " ")).toThrow();
    expect(() => buildViewpointShareUrl("", "abc")).toThrow();
  });
});

describe("copyViewpointLink", () => {
  it("copies with the clipboard when it works", async () => {
    let copied = "";
    const result = await copyViewpointLink(url, {
      clipboard: {
        writeText: async (text) => {
          copied = text;
        },
      },
    });
    expect(result).toBe("copied");
    expect(copied).toBe(url);
  });

  it("uses the share sheet when the clipboard is denied", async () => {
    let shared = "";
    const result = await copyViewpointLink(url, {
      clipboard: { writeText: rejecting() },
      share: async (data) => {
        shared = data.url;
      },
    });
    expect(result).toBe("shared");
    expect(shared).toBe(url);
  });

  it("treats a closed share sheet as handled", async () => {
    const result = await copyViewpointLink(url, {
      clipboard: { writeText: rejecting() },
      share: rejecting("AbortError"),
    });
    expect(result).toBe("shared");
  });

  it("falls back when sharing fails", async () => {
    const result = await copyViewpointLink(url, {
      clipboard: { writeText: rejecting() },
      share: rejecting("NotAllowedError"),
    });
    expect(result).toBe("fallback");
  });

  it("falls back when neither API exists", async () => {
    expect(await copyViewpointLink(url, {})).toBe("fallback");
  });
});
