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
  // Off deliberately: maps were ~80% of the tarball (index.js.map alone was
  // 1.2MB of a 740kB package). Debugging into the package shows bundled
  // output rather than source — flip this back if that ever costs more than
  // the bytes save.
  sourcemap: false,
  minify: true,
  clean: true,
  external: ["react", "react-dom"],
  // Next/RSC consumers need the directive intact on every client chunk.
  banner: { js: '"use client";' },
});
