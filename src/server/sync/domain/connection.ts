/**
 * Calendar-capability state for one mirrored external calendar. The install
 * itself (credential, label, status machine) lives in the `apps` context;
 * what stays here is what only the CALENDAR engine cares about: the sync
 * cursor and the watch channel, both per-calendar because that is their
 * real scope on every provider.
 */

import type { CalendarId, InstallId } from "@/server/shared";

export interface ConnectionCalendar {
  readonly id: string;
  readonly installId: InstallId;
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
