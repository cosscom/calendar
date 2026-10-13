/** The public path is compiled into the client bundle by Next.js at build time. */
export const BASE_PATH = process.env.NEXT_PUBLIC_KLOQ_BASE_PATH ?? "";

/** The public origin; the current www host remains the default until migration. */
const SITE_ORIGIN = (process.env.KLOQ_SITE_ORIGIN ?? "https://www.kloq.dev").replace(/\/$/, "");

/** Public site URL, including its optional subpath. */
export const SITE_URL = `${SITE_ORIGIN}${BASE_PATH}`;

/** Add the deployment prefix to a root-relative route. */
export const withBasePath = (path: string) =>
  BASE_PATH ? (path === "/" ? BASE_PATH : `${BASE_PATH}${path}`) : path;

/** Absolute URL for a site-relative path. `canonical("/docs/theming")`. */
export const abs = (path: string) => new URL(withBasePath(path), SITE_ORIGIN).toString();

/** Compact host and path for social card labels. */
export const siteLabel = (path: string) => {
  const url = new URL(abs(path));
  return `${url.host.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}`;
};

/** The `alternates` block every indexable page carries. */
export const canonical = (path: string) => ({ canonical: abs(path) });
