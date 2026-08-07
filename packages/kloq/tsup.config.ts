import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    themes: "src/lib/themes.ts",
    "design-mode": "src/design-mode/index.ts",
    settings: "src/settings.ts",
  },
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ["react", "react-dom"],
  // Next/RSC consumers need the directive intact on every client chunk.
  banner: { js: '"use client";' },
});
