/**
 * Public surface of the Sync context. `import { sync } from "@/server/sync"`
 * is the only entry point the app layer may use.
 */

import "server-only";

import { after } from "next/server";

import { getEntitlements } from "@/server/billing";
import { accessTokenPort } from "@/server/identity";
import { scheduling } from "@/server/scheduling";
import { type ConnectionId, type UserId, newId } from "@/server/shared";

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
  DrizzleConnectionRepository,
  DrizzleOutboxRepository,
} from "./infra/repositories";

export type {
  CalendarConnection,
  ConnectionCalendar,
  ConnectionStatus,
  ExternalCalendar,
  SyncError,
} from "./domain";
export type { ConnectInput, ConnectionSyncReport } from "./application";

/** Per-connection in-flight inline syncs, so fallbacks coalesce per instance. */
const inflightInline = new Map<string, Promise<unknown>>();

export function makeSyncService(ports: SyncPorts) {
  const schedulingPorts = scheduling.ports;

  const runInline = (connectionId: ConnectionId): Promise<unknown> => {
    const existing = inflightInline.get(connectionId);
    if (existing) return existing;
    const run = runConnectionSync(ports, schedulingPorts, connectionId)
      .catch(() => {})
      .finally(() => inflightInline.delete(connectionId));
    inflightInline.set(connectionId, run);
    return run;
  };

  /** After the response when possible; inline await otherwise. */
  const scheduleInline = (connectionId: ConnectionId): Promise<unknown> => {
    try {
      after(() => runInline(connectionId));
      return Promise.resolve();
    } catch {
      return runInline(connectionId);
    }
  };

  return {
    listConnectableCalendars: (accountId: string) =>
      listConnectableCalendars(ports, accountId),
    connectCalendars: (input: ConnectInput) =>
      connectCalendars(ports, schedulingPorts, input),
    subscribeIcsFeed: (input: SubscribeFeedInput) =>
      subscribeIcsFeed(ports, schedulingPorts, input),
    disconnectConnection: (connectionId: ConnectionId) =>
      disconnectConnection(ports, schedulingPorts, connectionId),
    runConnectionSync: (connectionId: ConnectionId) =>
      runConnectionSync(ports, schedulingPorts, connectionId),
    ensureWatches: (connectionId: ConnectionId, address: string) =>
      ensureWatches(ports, connectionId, address),

    /**
     * Nudge after a local mutation: ask Inngest to run the connection sync
     * (drain + inbound). When Inngest is unreachable or unconfigured — no
     * event key in prod, no dev server locally — fall back to running the
     * sync inline after the response, so pushes never depend on Inngest.
     */
    requestSync: async (userId: UserId) => {
      const connections = await ports.connections.listByUser(userId);
      await Promise.all(
        connections.map((c) =>
          inngest
            .send(syncRequested.create({ connectionId: c.id }))
            .catch(() => scheduleInline(c.id)),
        ),
      );
    },

    /** Same nudge for one known connection — the webhook receiver's path. */
    requestConnectionSync: (connectionId: ConnectionId) =>
      inngest
        .send(syncRequested.create({ connectionId }))
        .then(() => undefined)
        .catch(() => scheduleInline(connectionId).then(() => undefined)),

    listConnections: (userId: UserId) => ports.connections.listByUser(userId),
    listActiveConnections: () => ports.connections.listActive(),
    listConnectionCalendars: (connectionId: ConnectionId) =>
      ports.connections.listCalendars(connectionId),
    findConnection: (connectionId: ConnectionId) =>
      ports.connections.findById(connectionId),
    findCalendarByWatchChannel: (channelId: string) =>
      ports.connections.findCalendarByWatchChannel(channelId),

    ports,
  };
}

export type SyncService = ReturnType<typeof makeSyncService>;

export const sync: SyncService = makeSyncService({
  connections: new DrizzleConnectionRepository(),
  outbox: new DrizzleOutboxRepository(),
  providers: [new GoogleCalendarAdapter(), new IcsFeedAdapter()],
  accessTokens: accessTokenPort,
  entitlements: {
    maxConnections: async (userId: UserId) =>
      (await getEntitlements(userId)).maxConnections,
  },
  newId,
  now: () => new Date(),
});
