import type { MetadataRoute } from "next";
import { source } from "@/lib/source";
import { COMPETITORS } from "@/lib/compare";
import { TOOLS } from "@/lib/tools";
import { abs } from "@/lib/site";
import { waitlist } from "@/flags";

/**
 * Every indexable URL. The docs half is derived from the loader, so a new
 * .mdx file is in the sitemap the moment it exists — no second list to forget.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paused = await waitlist();
  const marketing: MetadataRoute.Sitemap = [
    { url: abs("/"), changeFrequency: "weekly", priority: 1 },
    { url: abs("/demo"), changeFrequency: "weekly", priority: 0.9 },
    paused
      ? { url: abs("/waitlist"), changeFrequency: "monthly", priority: 0.9 }
      : { url: abs("/pricing"), changeFrequency: "monthly", priority: 0.9 },
    { url: abs("/compare"), changeFrequency: "monthly", priority: 0.8 },
    { url: abs("/tools"), changeFrequency: "monthly", priority: 0.8 },
  ];

  // the two clusters written for search rather than for existing users
  const compare: MetadataRoute.Sitemap = COMPETITORS.map((c) => ({
    url: abs(`/compare/${c.slug}`),
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  const tools: MetadataRoute.Sitemap = TOOLS.map((t) => ({
    url: abs(`/tools/${t.slug}`),
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  const docs: MetadataRoute.Sitemap = source.getPages().map((page) => ({
    url: abs(page.url),
    changeFrequency: "monthly",
    // the docs index is the section's hub; every page under it is a peer
    priority: page.url === "/docs" ? 0.9 : 0.7,
  }));

  return [...marketing, ...compare, ...tools, ...docs];
}
