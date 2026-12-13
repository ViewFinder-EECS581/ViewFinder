import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next-path";

const origin = "https://viewfinder.test";

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/upload?x=1#top", origin)).toBe("/upload?x=1#top");
  });

  it.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "//[", "/.//evil.com", "/a/..//evil.com", "/%2e//evil.com", "/./\\evil.com", null])(
    "rejects %j",
    (next) => {
      expect(safeNextPath(next, origin)).toBe("/map");
    },
  );
});
