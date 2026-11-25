import { defineConfig } from "tsup";

export default defineConfig({
  // one entry per installable piece, matching the registry items in src/registry/pieces.ts
  entry: {
    index: "src/index.ts",
    core: "src/core.ts",
    themes: "src/lib/themes.ts",
    "design-mode": "src/design-mode/index.ts",
    settings: "src/settings.ts",
    month: "src/month.tsx",
    year: "src/year.tsx",
    agenda: "src/agenda.tsx",
    timeline: "src/timeline/index.tsx",
    "event-panel": "src/event-panel.tsx",
    command: "src/command.tsx",
    "context-menus": "src/context-menus.tsx",
    shortcuts: "src/shortcuts.tsx",
    recurrence: "src/recurrence.tsx",
    toolbar: "src/toolbar.ts",
    "calendar-list": "src/calendar-list.ts",
    parts: "src/parts.ts",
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
