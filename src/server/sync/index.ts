/**
 * Public surface of the Sync (calendar-capability) context. Installs and
 * credentials live in `@/server/apps`; this context owns mirroring, cursors,
 * watches, and the outbox — and consumes installs through apps' ports.
 */

import "server-only";

import { after } from "next/server";

import { apps } from "@/server/apps";
import { getEntitlements } from "@/server/billing";
import { scheduling } from "@/server/scheduling";
import { type InstallId, type UserId, newId } from "@/server/shared";

import {
  type ConnectInput,
  type SubscribeFeedInput,
  type SyncPorts,
  connectCalendars,
  disconnectConnection,
  ensureWatches,
  listConnectableCalendars,
  runConnectionSync,
  subscribeIcsFeed,
} from "./application";
import { GoogleCalendarAdapter } from "./infra/google/adapter";
import { IcsFeedAdapter } from "./infra/ics/adapter";
import { inngest, syncRequested } from "./inngest/client";
import {
  DrizzleCalendarStateRepository,
  DrizzleOutboxRepository,
} from "./infra/repositories";

export type { ConnectionCalendar, ExternalCalendar, SyncError } from "./domain";
export type { AppInstall } from "@/server/apps";
export type { ConnectInput, ConnectionSyncReport } from "./application";

/** Per-install in-flight inline syncs, so fallbacks coalesce per instance. */
const inflightInline = new Map<string, Promise<unknown>>();

export function makeSyncService(ports: SyncPorts) {
  const schedulingPorts = scheduling.ports;

  const runInline = (installId: InstallId): Promise<unknown> => {
    const existing = inflightInline.get(installId);
    if (existing) return existing;
    const run = runConnectionSync(ports, schedulingPorts, installId)
      .catch(() => {})
      .finally(() => inflightInline.delete(installId));
    inflightInline.set(installId, run);
    return run;
  };

  /** After the response when possible; inline await otherwise. */
  const scheduleInline = (installId: InstallId): Promise<unknown> => {
    try {
      after(() => runInline(installId));
      return Promise.resolve();
    } catch {
      return runInline(installId);
    }
  };

  return {
    listConnectableCalendars: (accountId: string) =>
      listConnectableCalendars(ports, accountId),
    connectCalendars: (input: ConnectInput) =>
      connectCalendars(ports, schedulingPorts, input),
    subscribeIcsFeed: (input: SubscribeFeedInput) =>
      subscribeIcsFeed(ports, schedulingPorts, input),
    disconnectConnection: (installId: InstallId) =>
      disconnectConnection(ports, schedulingPorts, installId),
    runConnectionSync: (installId: InstallId) =>
      runConnectionSync(ports, schedulingPorts, installId),
    ensureWatches: (installId: InstallId, address: string) =>
      ensureWatches(ports, installId, address),

    /**
     * Nudge after a local mutation: ask Inngest to run the install's sync
     * (drain + inbound). When Inngest is unreachable or unconfigured, fall
     * back to running the sync inline after the response.
     */
    requestSync: async (userId: UserId) => {
      const installs = await ports.installs.listByUser(userId);
      await Promise.all(
        installs.map((i) =>
          inngest
            .send(syncRequested.create({ connectionId: i.id }))
            .catch(() => scheduleInline(i.id)),
        ),
      );
    },

    /** Same nudge for one known install — the webhook receiver's path. */
    requestConnectionSync: (installId: InstallId) =>
      inngest
        .send(syncRequested.create({ connectionId: installId }))
        .then(() => undefined)
        .catch(() => scheduleInline(installId).then(() => undefined)),

    listConnections: (userId: UserId) => ports.installs.listByUser(userId),
    listActiveConnections: () => ports.installs.listActive(),
    listConnectionCalendars: (installId: InstallId) =>
      ports.calendars.listByInstall(installId),
    findConnection: (installId: InstallId) => ports.installs.findById(installId),
    findCalendarByWatchChannel: (channelId: string) =>
      ports.calendars.findByWatchChannel(channelId),

    ports,
  };
}

export type SyncService = ReturnType<typeof makeSyncService>;

export const sync: SyncService = makeSyncService({
  installs: apps.installs,
  calendars: new DrizzleCalendarStateRepository(),
  outbox: new DrizzleOutboxRepository(),
  providers: [new GoogleCalendarAdapter(), new IcsFeedAdapter()],
  access: apps.access,
  entitlements: {
    maxConnections: async (userId: UserId) =>
      (await getEntitlements(userId)).maxConnections,
  },
  newId,
  now: () => new Date(),
});
