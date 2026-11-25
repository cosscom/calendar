import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

const nextConfig: NextConfig = {
  // Set at build time when this app is served below another site's root.
  basePath: process.env.NEXT_PUBLIC_KLOQ_BASE_PATH || undefined,
  // the demo consumes the library as TypeScript source (tsconfig paths) so edits hot-reload
  transpilePackages: ["@kloq/kloq"],
  // every docs page also answers as raw markdown at `<url>.mdx` — the convention
  // agents and editors look for. The handler lives at /raw/docs/… because a route
  // handler can't share a segment with the page it mirrors.
  async rewrites() {
    return [
      { source: "/docs.mdx", destination: "/raw/docs" },
      { source: "/docs/:path*.mdx", destination: "/raw/docs/:path*" },
    ];
  },
};

export default createMDX()(nextConfig);
