import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The demo consumes the library as TypeScript source (tsconfig paths →
  // packages/chrono/src) so edits hot-reload; Next must transpile it.
  transpilePackages: ["@sean-brydon/chrono"],
};

export default nextConfig;
