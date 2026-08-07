import type { InstallId, Result, UserId } from "@/server/shared";
import type {
  Access,
  AccessPort,
  InstallationRepository,
} from "@/server/apps/application/ports";

import type {
  ConnectionCalendar,
  ExternalCalendar,
  ExternalChange,
  PushPayload,
  SyncError,
  WatchChannel,
} from "../domain";

export type { Access, AccessPort, InstallationRepository };

export interface SyncPage {
  readonly changes: readonly ExternalChange[];
  readonly nextSyncToken: string;
}

/**
 * One adapter per calendar-capable app. `Access` is resolved by the apps
 * context; the adapter never learns where credentials live.
 */
export interface CalendarProviderPort {
  /** Catalog app id this adapter serves. */
  readonly provider: string;
  /** False for read-only sources — the drain drops their outbox rows. */
  readonly supportsPush: boolean;
  /** False when there is nothing to watch — renewal skips the install. */
  readonly supportsWatch: boolean;
  listCalendars(access: Access): Promise<Result<ExternalCalendar[], SyncError>>;
  /** Bounded initial sync; the returned token carries the bounds forward. */
  fullSync(
    access: Access,
    externalCalendarId: string,
  ): Promise<Result<SyncPage, SyncError>>;
  deltaSync(
    access: Access,
    externalCalendarId: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>>;
  watch(
    access: Access,
    externalCalendarId: string,
    input: { channelId: string; token: string; address: string },
  ): Promise<Result<WatchChannel, SyncError>>;
  unwatch(
    access: Access,
    channelId: string,
    resourceId: string,
  ): Promise<Result<null, SyncError>>;

  /* outbound */
  createEvent(
    access: Access,
    externalCalendarId: string,
    payload: PushPayload,
  ): Promise<Result<{ externalId: string; etag: string | null }, SyncError>>;
  patchEvent(
    access: Access,
    externalCalendarId: string,
    externalId: string,
    payload: PushPayload,
  ): Promise<Result<{ etag: string | null }, SyncError>>;
  /** Already-gone (404/410) counts as success — the goal state holds. */
  deleteEvent(
    access: Access,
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

/** Calendar-capability state (mirrors, cursors, watches), keyed by install. */
export interface CalendarStateRepository {
  listByInstall(installId: InstallId): Promise<ConnectionCalendar[]>;
  findByWatchChannel(channelId: string): Promise<ConnectionCalendar | null>;
  /** The mirror relationship for a Scheduling calendar, if it has one. */
  findByCalendarId(calendarId: string): Promise<ConnectionCalendar | null>;
  save(calendar: ConnectionCalendar): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface SyncPorts {
  readonly installs: InstallationRepository;
  readonly calendars: CalendarStateRepository;
  readonly outbox: OutboxRepository;
  readonly providers: readonly CalendarProviderPort[];
  readonly access: AccessPort;
  /** Billing's port, narrowed to what the connect gate needs. */
  readonly entitlements: {
    maxConnections(userId: UserId): Promise<number>;
  };
  readonly newId: () => string;
  readonly now: () => Date;
}

/** The adapter for an install's app id; unknown ids sync nothing. */
export function providerFor(
  ports: SyncPorts,
  appId: string,
): CalendarProviderPort | null {
  return ports.providers.find((p) => p.provider === appId) ?? null;
}
