/**
 * A `CalendarConnection` is a user's grant to one provider account; a
 * `ConnectionCalendar` is one external calendar mirrored through it. Sync
 * state (cursor, watch channel) is per calendar — that is its real scope on
 * every provider.
 */

import type { CalendarId, ConnectionId, UserId } from "@/server/shared";

export type ConnectionStatus = "active" | "expired" | "revoked" | "error";

export interface CalendarConnection {
  readonly id: ConnectionId;
  readonly userId: UserId;
  readonly provider: string;
  /** Better Auth `account.id`; null for unauthenticated sources (ICS feeds). */
  readonly accountId: string | null;
  readonly accountLabel: string;
  readonly status: ConnectionStatus;
  readonly lastError: string | null;
}

export interface ConnectionCalendar {
  readonly id: string;
  readonly connectionId: ConnectionId;
  readonly externalCalendarId: string;
  /** The Scheduling calendar (kind `mirrored`) shadowing it. */
  readonly calendarId: CalendarId;
  /** Null → next run full-syncs (first run, or provider invalidated it). */
  readonly syncToken: string | null;
  readonly watchChannelId: string | null;
  readonly watchResourceId: string | null;
  readonly watchExpiresAt: Date | null;
  /** Secret echoed back on webhook pings — how pings authenticate. */
  readonly watchToken: string | null;
  readonly lastSyncedAt: Date | null;
}

export const markActive = (c: CalendarConnection): CalendarConnection =>
  c.status === "active" && c.lastError === null
    ? c
    : { ...c, status: "active", lastError: null };

export const markRevoked = (c: CalendarConnection): CalendarConnection => ({
  ...c,
  status: "revoked",
  lastError: null,
});

export const markError = (
  c: CalendarConnection,
  detail: string,
): CalendarConnection => ({ ...c, status: "error", lastError: detail });

/** A revoked connection needs the user, not a retry loop. */
export const isSyncable = (c: CalendarConnection): boolean =>
  c.status !== "revoked";

export interface WatchChannel {
  readonly channelId: string;
  readonly resourceId: string;
  readonly expiresAt: Date;
  readonly token: string;
}

export const withWatch = (
  cc: ConnectionCalendar,
  watch: WatchChannel,
): ConnectionCalendar => ({
  ...cc,
  watchChannelId: watch.channelId,
  watchResourceId: watch.resourceId,
  watchExpiresAt: watch.expiresAt,
  watchToken: watch.token,
});

export const withoutWatch = (cc: ConnectionCalendar): ConnectionCalendar => ({
  ...cc,
  watchChannelId: null,
  watchResourceId: null,
  watchExpiresAt: null,
  watchToken: null,
});

export const watchNeedsRenewal = (
  cc: ConnectionCalendar,
  now: Date,
  leadMs = 24 * 60 * 60 * 1000,
): boolean =>
  cc.watchChannelId !== null &&
  cc.watchExpiresAt !== null &&
  cc.watchExpiresAt.getTime() - now.getTime() < leadMs;

export const withSyncToken = (
  cc: ConnectionCalendar,
  syncToken: string,
  now: Date,
): ConnectionCalendar => ({ ...cc, syncToken, lastSyncedAt: now });

export const withInvalidatedSyncToken = (
  cc: ConnectionCalendar,
): ConnectionCalendar => ({ ...cc, syncToken: null });
