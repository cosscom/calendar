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
  connectionLimitReached,
  connectionNotFound,
  normalizeFeedUrl,
  providerUnauthorized,
  providerUnavailable,
} from "../domain";
import { type SyncPorts, providerFor } from "./ports";

/** The picker's rows: the provider's calendars, flagged if already mirrored. */
export async function listConnectableCalendars(
  sync: SyncPorts,
  accountId: string,
  providerName = "google",
): Promise<Result<Array<ExternalCalendar & { mirrored: boolean }>, SyncError>> {
  const provider = providerFor(sync, providerName);
  if (!provider) return err(providerUnauthorized(providerName));

  const accessToken = await sync.accessTokens.getAccessToken({
    provider: provider.provider,
    accountId,
  });
  if (accessToken === null) return err(providerUnauthorized(provider.provider));

  const external = await provider.listCalendars(accessToken);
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
  readonly provider?: string;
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

  // The meter gates new accounts only — reconnects and re-selection are
  // repair, not expansion, and are exempt by construction.
  if (existing === null) {
    const limit = await sync.entitlements.maxConnections(input.userId);
    const current = await sync.connections.countActiveAuthed(input.userId);
    if (current >= limit) return err(connectionLimitReached(limit));
  }

  const connection: CalendarConnection = existing
    ? { ...existing, status: "active", lastError: null }
    : {
        id: asConnectionId(sync.newId()),
        userId: input.userId,
        provider: input.provider ?? "google",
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
  const provider = providerFor(sync, connection.provider);
  const accessToken = provider?.requiresAuth
    ? await sync.accessTokens.getAccessToken({
        provider: connection.provider,
        accountId: connection.accountId ?? "",
      })
    : null;

  for (const cc of calendars) {
    if (provider && accessToken && cc.watchChannelId && cc.watchResourceId) {
      await provider.unwatch(accessToken, cc.watchChannelId, cc.watchResourceId);
    }
    await deleteMirroredCalendar(scheduling, cc.calendarId);
  }

  await sync.connections.delete(connectionId);
  return ok(null);
}

export interface SubscribeFeedInput {
  readonly userId: UserId;
  readonly url: string;
  readonly name?: string;
}

/**
 * Subscribe to a public ICS feed: one `ics` connection per feed, with the
 * feed URL as the mirrored calendar's external id. Re-subscribing to the
 * same URL returns the existing connection.
 */
export async function subscribeIcsFeed(
  sync: SyncPorts,
  scheduling: SchedulingPorts,
  input: SubscribeFeedInput,
): Promise<Result<CalendarConnection, SyncError>> {
  const url = normalizeFeedUrl(input.url);
  if (!url) {
    return err(
      providerUnavailable(
        "ics",
        "that doesn't look like an https:// or webcal:// calendar URL",
      ),
    );
  }

  const existing = await sync.connections.listByUser(input.userId);
  for (const connection of existing.filter((c) => c.provider === "ics")) {
    const calendars = await sync.connections.listCalendars(connection.id);
    if (calendars.some((cc) => cc.externalCalendarId === url)) {
      return ok(connection);
    }
  }

  const label = input.name?.trim() || new URL(url).hostname;
  const connection: CalendarConnection = {
    id: asConnectionId(sync.newId()),
    userId: input.userId,
    provider: "ics",
    accountId: null,
    accountLabel: label,
    status: "active",
    lastError: null,
  };
  await sync.connections.save(connection);

  const color: CalendarColor =
    CALENDAR_COLORS[existing.length % CALENDAR_COLORS.length];
  const calendar = await createMirroredCalendar(scheduling, {
    ownerId: input.userId,
    name: label,
    color,
  });
  if (!calendar.ok) {
    await sync.connections.delete(connection.id);
    return err(providerUnavailable("ics", "could not create the calendar"));
  }

  await sync.connections.saveCalendar({
    id: sync.newId(),
    connectionId: connection.id,
    externalCalendarId: url,
    calendarId: calendar.value.id,
    syncToken: null,
    watchChannelId: null,
    watchResourceId: null,
    watchExpiresAt: null,
    watchToken: null,
    lastSyncedAt: null,
  });

  return ok(connection);
}
