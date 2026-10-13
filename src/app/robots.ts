import type { MetadataRoute } from "next";
import { abs, withBasePath } from "@/lib/site";

/** Keep API responses out of search indexes; the public registry remains reachable. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: withBasePath("/"),
      disallow: [withBasePath("/api/")],
    },
    sitemap: abs("/sitemap.xml"),
  };
}
