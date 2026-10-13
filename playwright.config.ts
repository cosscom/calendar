import { defineConfig } from "@playwright/test";

// Port 3000 is often occupied by an unrelated local app. Never silently run
// the suite against whatever happens to answer there.
const port = Number(process.env.KLOQ_E2E_PORT ?? 3317);
const baseURL = process.env.KLOQ_URL ?? `http://127.0.0.1:${port}`;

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
    baseURL,
    // the calendar is a pointer-driven app; a trace is the only way to see
    // what a failed gesture actually did
    trace: "retain-on-failure",
  },
  /* A dedicated port makes a green run mean we tested this repo. KLOQ_URL
     opts into an externally managed server, for production-build checks. */
  webServer: process.env.KLOQ_URL
    ? undefined
    : {
        command: `npx next dev -p ${port} -H 127.0.0.1`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
