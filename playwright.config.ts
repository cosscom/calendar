import { defineConfig } from "@playwright/test";

/**
 * Browser verification — the half of VERIFY.md a machine can actually answer.
 *
 * The unit suite runs in Node: no DOM, no gestures, no animation. These drive
 * the real app, so they cover the paths that have historically broken
 * silently — recurrence above all, which produced six bugs before anything
 * exercised it in a browser.
 *
 * Still NOT covered here, and still in VERIFY.md: screen readers, real touch
 * hardware, and cross-browser clipboard permissions.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: process.env.KLOQ_URL ?? "http://localhost:3000",
    // the calendar is a pointer-driven app; a trace is the only way to see
    // what a failed gesture actually did
    trace: "retain-on-failure",
  },
  /* Reuses a dev server if one is already up (yours, on :3000) and starts
     one otherwise. Each test gets a fresh browser context, so localStorage
     is clean per test and your own session is untouched. */
  webServer: {
    command: "npx next dev -p 3000",
    url: process.env.KLOQ_URL ?? "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
