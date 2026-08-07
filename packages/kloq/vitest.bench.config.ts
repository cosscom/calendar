import { defineConfig } from "vitest/config";

/**
 * Benchmarks live in their own config so `vitest run` — the gate — never picks
 * them up and never pays for them. Same node environment as the test suite:
 * everything measured here is the pure layer, which is the honest half of a
 * performance claim (no DOM, no React, no jsdom fudge factor).
 *
 * `npm run bench -w kloq`
 */
export default defineConfig({
  test: {
    environment: "node",
    benchmark: {
      include: ["src/**/*.bench.ts"],
    },
  },
});
