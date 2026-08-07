import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Tests for `src/server`.
 *
 * Mostly domain and application layers, which are pure by the dependency rule
 * and need no database. The exception is `*.db.test.ts` under `infra/`: some
 * guarantees (the unique index that makes provisioning race-safe) are
 * Postgres's, and a fake cannot prove them. Those skip themselves when
 * `DATABASE_URL` is unset. Component tests live in `packages/kloq`
 * (`npm test`); browser tests are Playwright (`npm run test:e2e`).
 */

// Vitest runs outside Next, so `.env.local` is not loaded for us — same reason
// `drizzle.config.ts` does this.
if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/server/**/*.test.ts"],
    // The contexts are skeletons until milestone 2; an empty run isn't a failure.
    passWithNoTests: true,
  },
});
