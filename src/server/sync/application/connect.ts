import {
  type ConnectionId,
  type Result,
  type UserId,
  asConnectionId,
  err,
  ok,
} from "@/server/shared";
import {
  CALENDAR_COLORS,
  type CalendarColor,
} from "@/server/scheduling/domain";
import {
  type SchedulingPorts,
  createMirroredCalendar,
  deleteMirroredCalendar,
} from "@/server/scheduling/application";

import {
  type CalendarConnection,
  type ConnectionCalendar,
  type ExternalCalendar,
  type SyncError,
  connectionNotFound,
  providerUnauthorized,
} from "../domain";
import { type SyncPorts } from "./ports";

/** The picker's rows: the provider's calendars, flagged if already mirrored. */
export async function listConnectableCalendars(
  sync: SyncPorts,
  accountId: string,
): Promise<Result<Array<ExternalCalendar & { mirrored: boolean }>, SyncError>> {
  const accessToken = await sync.accessTokens.getAccessToken({
    provider: sync.provider.provider,
    accountId,
  });
  if (accessToken === null) return err(providerUnauthorized(sync.provider.provider));

  const external = await sync.provider.listCalendars(accessToken);
  if (!external.ok) return external;

  const existing = await sync.connections.findByAccountId(accountId);
  const mirrored = new Set(
    existing
      ? (await sync.connections.listCalendars(existing.id)).map(
          (c) => c.externalCalendarId,
        )
      : [],
  );

  return ok(
    external.value.map((c) => ({ ...c, mirrored: mirrored.has(c.externalId) })),
  );
}

export interface ConnectInput {
  readonly userId: UserId;
  readonly accountId: string;
  readonly accountLabel: string;
  readonly selections: ReadonlyArray<{
    readonly externalId: string;
    readonly name: string;
  }>;
}

/**
 * Create (or update) the connection for one provider account and mirror the
 * selected calendars. Idempotent per external calendar: re-selecting an
 * already-mirrored one leaves it alone; deselected ones are unmirrored and
 * their events removed with the calendar.
 */
export async function connectCalendars(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  input: ConnectInput,
): Promise<Result<CalendarConnection, SyncError>> {
  const existing = await sync.connections.findByAccountId(input.accountId);
  const connection: CalendarConnection = existing
    ? { ...existing, status: "active", lastError: null }
    : {
        id: asConnectionId(sync.newId()),
        userId: input.userId,
        provider: sync.provider.provider,
        accountId: input.accountId,
        accountLabel: input.accountLabel,
        status: "active",
        lastError: null,
      };
  await sync.connections.save(connection);

  const current = await sync.connections.listCalendars(connection.id);
  const byExternalId = new Map(current.map((c) => [c.externalCalendarId, c]));
  const selectedIds = new Set(input.selections.map((s) => s.externalId));

  for (const cc of current) {
    if (selectedIds.has(cc.externalCalendarId)) continue;
    await deleteMirroredCalendar(scheduling, cc.calendarId);
    await sync.connections.deleteCalendar(cc.id);
  }

  let colorIndex = current.length;
  for (const selection of input.selections) {
    if (byExternalId.has(selection.externalId)) continue;

    const color: CalendarColor =
      CALENDAR_COLORS[colorIndex++ % CALENDAR_COLORS.length];
    const calendar = await createMirroredCalendar(scheduling, {
      ownerId: input.userId,
      name: selection.name,
      color,
    });
    if (!calendar.ok) continue;

    const cc: ConnectionCalendar = {
      id: sync.newId(),
      connectionId: connection.id,
      externalCalendarId: selection.externalId,
      calendarId: calendar.value.id,
      syncToken: null,
      watchChannelId: null,
      watchResourceId: null,
      watchExpiresAt: null,
      watchToken: null,
      lastSyncedAt: null,
    };
    await sync.connections.saveCalendar(cc);
  }

  return ok(connection);
}

/** Remove the connection, its mirrors, and their events. Watches are stopped best-effort. */
export async function disconnectConnection(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  connectionId: ConnectionId,
): Promise<Result<null, SyncError>> {
  const connection = await sync.connections.findById(connectionId);
  if (!connection) return err(connectionNotFound(connectionId));

  const calendars = await sync.connections.listCalendars(connectionId);
  const accessToken = await sync.accessTokens.getAccessToken({
    provider: connection.provider,
    accountId: connection.accountId,
  });

  for (const cc of calendars) {
    if (accessToken && cc.watchChannelId && cc.watchResourceId) {
      await sync.provider.unwatch(accessToken, cc.watchChannelId, cc.watchResourceId);
    }
    await deleteMirroredCalendar(scheduling, cc.calendarId);
  }

  await sync.connections.delete(connectionId);
  return ok(null);
}
