/**
 * The one canonical origin. The apex 308s to www (Stripe's webhook learned this
 * the hard way), so every absolute URL we emit — metadataBase, canonicals, OG
 * images, the sitemap, llms.txt — has to be built on www or it is a redirect.
 */
export const SITE_URL = "https://www.kloq.dev";

/** Absolute URL for a site-relative path. `canonical("/docs/theming")`. */
export const abs = (path: string) => new URL(path, SITE_URL).toString();

/** The `alternates` block every indexable page carries. */
export const canonical = (path: string) => ({ canonical: abs(path) });
