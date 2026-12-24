export function authDestination(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
      value.includes("\\") || /[\x00-\x1f\x7f]/.test(value)) return fallback;
  const url = new URL(value, "https://app.invalid");
  if (url.pathname.startsWith("//")) return fallback;
  return url.pathname + url.search + url.hash;
}
