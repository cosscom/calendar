import type { ConnectionId, Result, UserId } from "@/server/shared";

import type {
  CalendarConnection,
  ConnectionCalendar,
  ExternalCalendar,
  ExternalChange,
  PushPayload,
  SyncError,
  WatchChannel,
} from "../domain";

export interface SyncPage {
  readonly changes: readonly ExternalChange[];
  readonly nextSyncToken: string;
}

/**
 * One adapter per provider. Access tokens are passed in — the adapter is
 * stateless and never learns where tokens come from.
 */
export interface CalendarProviderPort {
  readonly provider: string;
  /** False for public feeds — the engine skips the token flow entirely. */
  readonly requiresAuth: boolean;
  /** False for read-only sources — the drain drops their outbox rows. */
  readonly supportsPush: boolean;
  /** False when there is nothing to watch — renewal skips the connection. */
  readonly supportsWatch: boolean;
  listCalendars(
    accessToken: string,
  ): Promise<Result<ExternalCalendar[], SyncError>>;
  /** Bounded initial sync; the returned token carries the bounds forward. */
  fullSync(
    accessToken: string,
    externalCalendarId: string,
  ): Promise<Result<SyncPage, SyncError>>;
  deltaSync(
    accessToken: string,
    externalCalendarId: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>>;
  watch(
    accessToken: string,
    externalCalendarId: string,
    input: { channelId: string; token: string; address: string },
  ): Promise<Result<WatchChannel, SyncError>>;
  unwatch(
    accessToken: string,
    channelId: string,
    resourceId: string,
  ): Promise<Result<null, SyncError>>;

  /* outbound */
  createEvent(
    accessToken: string,
    externalCalendarId: string,
    payload: PushPayload,
  ): Promise<Result<{ externalId: string; etag: string | null }, SyncError>>;
  patchEvent(
    accessToken: string,
    externalCalendarId: string,
    externalId: string,
    payload: PushPayload,
  ): Promise<Result<{ etag: string | null }, SyncError>>;
  /** Already-gone (404/410) counts as success — the goal state holds. */
  deleteEvent(
    accessToken: string,
    externalCalendarId: string,
    externalId: string,
  ): Promise<Result<null, SyncError>>;
}

export interface OutboxEntry {
  readonly id: string;
  readonly eventId: string;
  readonly attempts: number;
  readonly lastError: string | null;
}

export interface OutboxRepository {
  /** Oldest first — pushes happen in the order the edits were made. */
  listAll(): Promise<OutboxEntry[]>;
  hasEvent(eventId: string): Promise<boolean>;
  delete(id: string): Promise<void>;
  /** LWW cancel: the provider won, the pending push must not fire. */
  deleteByEventId(eventId: string): Promise<void>;
  recordFailure(id: string, error: string): Promise<void>;
}

export interface ConnectionRepository {
  findById(id: ConnectionId): Promise<CalendarConnection | null>;
  findByAccountId(accountId: string): Promise<CalendarConnection | null>;
  listByUser(userId: UserId): Promise<CalendarConnection[]>;
  listActive(): Promise<CalendarConnection[]>;
  /** Authed = `accountId` not null, status ≠ `revoked`. ICS feeds never count. */
  countActiveAuthed(userId: UserId): Promise<number>;
  save(connection: CalendarConnection): Promise<void>;
  delete(id: ConnectionId): Promise<void>;

  listCalendars(connectionId: ConnectionId): Promise<ConnectionCalendar[]>;
  findCalendarByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null>;
  /** The mirror relationship for a Scheduling calendar, if it has one. */
  findCalendarByCalendarId(calendarId: string): Promise<ConnectionCalendar | null>;
  saveCalendar(calendar: ConnectionCalendar): Promise<void>;
  deleteCalendar(id: string): Promise<void>;
}

export interface AccessTokenPort {
  /** Null when the grant is gone — revoked, or consent withdrawn. */
  getAccessToken(input: {
    provider: string;
    accountId: string;
  }): Promise<string | null>;
}

export interface SyncPorts {
  readonly connections: ConnectionRepository;
  readonly outbox: OutboxRepository;
  readonly providers: readonly CalendarProviderPort[];
  readonly accessTokens: AccessTokenPort;
  /** Billing's port, narrowed to what the connect gate needs. */
  readonly entitlements: {
    maxConnections(userId: UserId): Promise<number>;
  };
  readonly newId: () => string;
  readonly now: () => Date;
}

/** The adapter for a connection's provider tag; unknown tags sync nothing. */
export function providerFor(
  ports: SyncPorts,
  name: string,
): CalendarProviderPort | null {
  return ports.providers.find((p) => p.provider === name) ?? null;
}
