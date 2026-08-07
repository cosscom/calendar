import type { ConnectionId, Result, UserId } from "@/server/shared";

import type {
  CalendarConnection,
  ConnectionCalendar,
  ExternalCalendar,
  ExternalChange,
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
}

export interface ConnectionRepository {
  findById(id: ConnectionId): Promise<CalendarConnection | null>;
  findByAccountId(accountId: string): Promise<CalendarConnection | null>;
  listByUser(userId: UserId): Promise<CalendarConnection[]>;
  listActive(): Promise<CalendarConnection[]>;
  save(connection: CalendarConnection): Promise<void>;
  delete(id: ConnectionId): Promise<void>;

  listCalendars(connectionId: ConnectionId): Promise<ConnectionCalendar[]>;
  findCalendarByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null>;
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
  readonly provider: CalendarProviderPort;
  readonly accessTokens: AccessTokenPort;
  readonly newId: () => string;
  readonly now: () => Date;
}
