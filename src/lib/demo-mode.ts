/** Local preview mode skips authentication and uses the built-in sample data. */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_VIEWFINDER_DEMO_MODE === "true";
}
