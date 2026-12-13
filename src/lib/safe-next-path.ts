export function safeNextPath(next: string | null, origin: string): string {
  if (!next?.startsWith("/")) return "/map";
  try {
    const url = new URL(next, origin);
    return url.origin === origin && !/^\/[/\\]/.test(url.pathname)
      ? url.pathname + url.search + url.hash
      : "/map";
  } catch {
    return "/map";
  }
}
