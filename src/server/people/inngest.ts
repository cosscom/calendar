/** People's Inngest functions, registered by the serve route. */

import { cron } from "inngest";

// Pragmatic cross-context import: one Inngest app, and its client lives with sync.
import { inngest } from "@/server/sync/inngest/client";

import { people } from "./index";

/**
 * Sweep-only v1: re-project events updated since the stored cursor. Heals
 * missed writes and doubles as the launch backfill (cursor starts at null).
 */
export const projectionSweep = inngest.createFunction(
  {
    id: "people-projection-sweep",
    triggers: [cron("*/15 * * * *")],
    concurrency: { limit: 1 },
    retries: 1,
  },
  async () => people.runProjectionSweep(),
);

export const peopleFunctions = [projectionSweep];
