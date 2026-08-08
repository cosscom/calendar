/**
 * Inngest functions — thin: parse, call the use case. Per-connection
 * concurrency (limit 1) keeps runs from interleaving; the debounce folds
 * webhook ping bursts into one run.
 */

import { cron } from "inngest";

// Same pragmatic cross-context import as people/inngest.ts: one Inngest app.
import { people } from "@/server/people";
import { asConnectionId } from "@/server/shared";
import { sync } from "@/server/sync";

import { inngest, syncRequested } from "./client";

export const syncConnection = inngest.createFunction(
  {
    id: "sync-connection",
    triggers: [syncRequested],
    concurrency: { key: "event.data.connectionId", limit: 1 },
    debounce: { key: "event.data.connectionId", period: "5s" },
    retries: 3,
  },
  async ({ event, step }) => {
    const result = await sync.runConnectionSync(
      asConnectionId(event.data.connectionId),
    );
    if (!result.ok) return { error: result.error };
    const contacts = await step.run("sync-contacts", () =>
      people.syncContacts(event.data.connectionId),
    );
    return { ...result.value, contacts };
  },
);

/** Missed webhooks — and the only sync path in local dev (no public HTTPS). */
export const fallbackPoll = inngest.createFunction(
  { id: "fallback-poll", triggers: [cron("*/15 * * * *")], retries: 1 },
  async ({ step }) => {
    const connections = await step.run("list-active", () =>
      sync.listActiveConnections(),
    );
    await Promise.all(
      connections.map((c) =>
        step.sendEvent(
          `poll-${c.id}`,
          syncRequested.create({ connectionId: c.id }),
        ),
      ),
    );
    return { polled: connections.length };
  },
);

/** Google watch channels expire after ~7 days; renew a day ahead. */
export const renewWatches = inngest.createFunction(
  { id: "renew-watches", triggers: [cron("0 */6 * * *")], retries: 1 },
  async ({ step }) => {
    const address = webhookAddress();
    if (!address) return { skipped: "no public base URL" };

    const connections = await step.run("list-active", () =>
      sync.listActiveConnections(),
    );

    let registered = 0;
    for (const c of connections) {
      const result = await step.run(`renew-${c.id}`, () =>
        sync.ensureWatches(asConnectionId(c.id), address),
      );
      if (result.ok) registered += result.value.registered;
    }
    return { registered };
  },
);

/** Null on localhost — watch channels need a public HTTPS address. */
export function webhookAddress(): string | null {
  const base = process.env.KLOQ_PUBLIC_URL ?? process.env.BETTER_AUTH_URL;
  if (!base || /localhost|127\.0\.0\.1/.test(base)) return null;
  return `${base.replace(/\/$/, "")}/api/webhooks/google`;
}

export const functions = [syncConnection, fallbackPoll, renewWatches];
