import { describe, expect, it } from "vitest";
import { isRecentRecovery } from "./recovery-session";

const now = 1_800_000_000;

describe("isRecentRecovery", () => {
  it("accepts a recovery login from the last 15 minutes", () => {
    expect(isRecentRecovery([{ method: "recovery", timestamp: now - 60 }], now)).toBe(true);
  });

  it("rejects an old recovery login", () => {
    expect(isRecentRecovery([{ method: "recovery", timestamp: now - 901 }], now)).toBe(false);
  });

  it("rejects password-only and missing amr", () => {
    expect(isRecentRecovery([{ method: "password", timestamp: now }], now)).toBe(false);
    expect(isRecentRecovery(["recovery"], now)).toBe(false);
    expect(isRecentRecovery(undefined, now)).toBe(false);
  });
});
