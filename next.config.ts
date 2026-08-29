import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

const nextConfig: NextConfig = {
  // the demo consumes the library as TypeScript source (tsconfig paths) so edits hot-reload
  transpilePackages: ["kloq"],
};

export default createMDX()(nextConfig);
