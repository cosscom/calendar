import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Pure-logic suite: no DOM needed. Anything that touches browser globals
    // (e.g. localStorage) stubs them explicitly so the seam under test is
    // visible in the test file rather than hidden in the environment.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "bin/**/*.test.ts"],
    setupFiles: ["src/test/dom-setup.ts"],
    // No TZ pin on purpose: resolveView/toICS work in local time, so the tests
    // build their dates with the local `Date(y, m, d)` constructor and pass in
    // any timezone. Clock-dependent bits (todayIndex, DTSTAMP) use fake timers.
  },
});
