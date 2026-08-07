/**
 * The feed-URL guard: users paste these and the SERVER fetches them — so no
 * plain http, no localhost, no private-range literals. (DNS rebinding is out
 * of scope for v1; the fetch carries no credentials or internal headers.)
 */
export function normalizeFeedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcal:/i, "https:"));
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    host.includes(":") // IPv6 literal
  ) {
    return null;
  }
  url.hash = "";
  return url.toString();
}
