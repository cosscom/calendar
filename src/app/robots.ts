import type { MetadataRoute } from "next";
import { abs } from "@/lib/site";

/**
 * The gated + transactional routes are already `robots: { index: false }` in
 * their metadata; disallowing them here keeps crawlers off the token endpoints
 * entirely rather than letting them fetch and then discover the noindex.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/r/", "/registry/token", "/registry/welcome"],
    },
    sitemap: abs("/sitemap.xml"),
  };
}
