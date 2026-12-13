export function isRecentRecovery(amr: unknown, now = Date.now() / 1000): boolean {
  return (
    Array.isArray(amr) &&
    amr.some(
      (entry) =>
        entry?.method === "recovery" &&
        typeof entry.timestamp === "number" &&
        now - entry.timestamp <= 900,
    )
  );
}
