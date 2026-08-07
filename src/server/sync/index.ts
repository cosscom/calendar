/**
 * Public surface of the Sync context. `import { sync } from "@/server/sync"`
 * is the only entry point the app layer may use.
 */

import "server-only";

import { accessTokenPort } from "@/server/identity";
import { scheduling } from "@/server/scheduling";
import { type ConnectionId, type UserId, newId } from "@/server/shared";

import {
  type ConnectInput,
  type SyncPorts,
  connectCalendars,
  disconnectConnection,
  ensureWatches,
  listConnectableCalendars,
  runConnectionSync,
} from "./application";
import { GoogleCalendarAdapter } from "./infra/google/adapter";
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

export function makeSyncService(ports: SyncPorts) {
  const schedulingPorts = scheduling.ports;
  return {
    listConnectableCalendars: (accountId: string) =>
      listConnectableCalendars(ports, accountId),
    connectCalendars: (input: ConnectInput) =>
      connectCalendars(ports, schedulingPorts, input),
    disconnectConnection: (connectionId: ConnectionId) =>
      disconnectConnection(ports, schedulingPorts, connectionId),
    runConnectionSync: (connectionId: ConnectionId) =>
      runConnectionSync(ports, schedulingPorts, connectionId),
    ensureWatches: (connectionId: ConnectionId, address: string) =>
      ensureWatches(ports, connectionId, address),

    /**
     * Best-effort nudge after a local mutation: ask Inngest to run the
     * connection sync (drain + inbound). Unreachable Inngest (local dev
     * without the dev server) is fine — the fallback poll drains later.
     */
    requestSync: async (userId: UserId) => {
      const connections = await ports.connections.listByUser(userId);
      await Promise.all(
        connections.map((c) =>
          inngest
            .send(syncRequested.create({ connectionId: c.id }))
            .catch(() => {}),
        ),
      );
    },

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
  provider: new GoogleCalendarAdapter(),
  accessTokens: accessTokenPort,
  newId,
  now: () => new Date(),
});
