import {
  type ConnectionId,
  type Result,
  type UserId,
  err,
  ok,
} from "@/server/shared";

import {
  type CalendarConnection,
  type ConnectionCalendar,
  type ExternalCalendar,
  type PushPayload,
  type SyncError,
  type WatchChannel,
} from "../../domain";
import {
  type AccessTokenPort,
  type CalendarProviderPort,
  type ConnectionRepository,
  type OutboxEntry,
  type OutboxRepository,
  type SyncPage,
  type SyncPorts,
} from "../ports";

export class FakeConnectionRepository implements ConnectionRepository {
  readonly connections = new Map<string, CalendarConnection>();
  readonly calendars = new Map<string, ConnectionCalendar>();

  async findById(id: ConnectionId): Promise<CalendarConnection | null> {
    return this.connections.get(id) ?? null;
  }

  async findByAccountId(accountId: string): Promise<CalendarConnection | null> {
    return (
      [...this.connections.values()].find((c) => c.accountId === accountId) ??
      null
    );
  }

  async listByUser(userId: UserId): Promise<CalendarConnection[]> {
    return [...this.connections.values()].filter((c) => c.userId === userId);
  }

  async listActive(): Promise<CalendarConnection[]> {
    return [...this.connections.values()].filter((c) => c.status !== "revoked");
  }

  async countActiveAuthed(userId: UserId): Promise<number> {
    return [...this.connections.values()].filter(
      (c) =>
        c.userId === userId && c.accountId !== null && c.status !== "revoked",
    ).length;
  }

  async save(connection: CalendarConnection): Promise<void> {
    this.connections.set(connection.id, connection);
  }

  async delete(id: ConnectionId): Promise<void> {
    this.connections.delete(id);
    for (const [key, cc] of this.calendars) {
      if (cc.connectionId === id) this.calendars.delete(key);
    }
  }

  async listCalendars(connectionId: ConnectionId): Promise<ConnectionCalendar[]> {
    return [...this.calendars.values()].filter(
      (cc) => cc.connectionId === connectionId,
    );
  }

  async findCalendarByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null> {
    return (
      [...this.calendars.values()].find(
        (cc) => cc.watchChannelId === channelId,
      ) ?? null
    );
  }

  async findCalendarByCalendarId(
    calendarId: string,
  ): Promise<ConnectionCalendar | null> {
    return (
      [...this.calendars.values()].find((cc) => cc.calendarId === calendarId) ??
      null
    );
  }

  async saveCalendar(calendar: ConnectionCalendar): Promise<void> {
    this.calendars.set(calendar.id, calendar);
  }

  async deleteCalendar(id: string): Promise<void> {
    this.calendars.delete(id);
  }
}

/** Scripted provider: queue results per method, record calls. */
export class FakeProvider implements CalendarProviderPort {
  readonly provider: string = "google";
  requiresAuth = true;
  supportsPush = true;
  supportsWatch = true;

  calendars: ExternalCalendar[] = [];
  fullSyncResults: Array<Result<SyncPage, SyncError>> = [];
  deltaSyncResults: Array<Result<SyncPage, SyncError>> = [];
  watchResult: Result<WatchChannel, SyncError> | null = null;
  createResults: Array<
    Result<{ externalId: string; etag: string | null }, SyncError>
  > = [];
  patchResults: Array<Result<{ etag: string | null }, SyncError>> = [];
  deleteResults: Array<Result<null, SyncError>> = [];
  readonly calls: string[] = [];
  readonly pushedPayloads: PushPayload[] = [];

  async listCalendars(): Promise<Result<ExternalCalendar[], SyncError>> {
    this.calls.push("listCalendars");
    return ok(this.calendars);
  }

  async fullSync(
    _token: string,
    externalCalendarId: string,
  ): Promise<Result<SyncPage, SyncError>> {
    this.calls.push(`fullSync:${externalCalendarId}`);
    const next = this.fullSyncResults.shift();
    if (!next) throw new Error("FakeProvider: no fullSync result queued");
    return next;
  }

  async deltaSync(
    _token: string,
    externalCalendarId: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>> {
    this.calls.push(`deltaSync:${externalCalendarId}:${syncToken}`);
    const next = this.deltaSyncResults.shift();
    if (!next) throw new Error("FakeProvider: no deltaSync result queued");
    return next;
  }

  async watch(
    _token: string,
    externalCalendarId: string,
    input: { channelId: string; token: string; address: string },
  ): Promise<Result<WatchChannel, SyncError>> {
    this.calls.push(`watch:${externalCalendarId}`);
    return (
      this.watchResult ??
      ok({
        channelId: input.channelId,
        resourceId: `resource-${externalCalendarId}`,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        token: input.token,
      })
    );
  }

  async unwatch(
    _token: string,
    channelId: string,
  ): Promise<Result<null, SyncError>> {
    this.calls.push(`unwatch:${channelId}`);
    return ok(null);
  }

  async createEvent(
    _token: string,
    externalCalendarId: string,
    payload: PushPayload,
  ): Promise<Result<{ externalId: string; etag: string | null }, SyncError>> {
    this.calls.push(`createEvent:${externalCalendarId}`);
    this.pushedPayloads.push(payload);
    return (
      this.createResults.shift() ??
      ok({ externalId: `gnew_${this.calls.length}`, etag: "epush" })
    );
  }

  async patchEvent(
    _token: string,
    externalCalendarId: string,
    externalId: string,
    payload: PushPayload,
  ): Promise<Result<{ etag: string | null }, SyncError>> {
    this.calls.push(`patchEvent:${externalCalendarId}:${externalId}`);
    this.pushedPayloads.push(payload);
    return this.patchResults.shift() ?? ok({ etag: "epush" });
  }

  async deleteEvent(
    _token: string,
    externalCalendarId: string,
    externalId: string,
  ): Promise<Result<null, SyncError>> {
    this.calls.push(`deleteEvent:${externalCalendarId}:${externalId}`);
    return this.deleteResults.shift() ?? ok(null);
  }
}

export class FakeOutboxRepository implements OutboxRepository {
  readonly rows = new Map<string, OutboxEntry>();
  private n = 0;

  /** Test helper mirroring the real enqueue: idempotent per event. */
  enqueue(eventId: string): void {
    const existing = [...this.rows.values()].find((r) => r.eventId === eventId);
    if (existing) {
      this.rows.set(existing.id, { ...existing, attempts: 0, lastError: null });
      return;
    }
    const id = `ob_${++this.n}`;
    this.rows.set(id, { id, eventId, attempts: 0, lastError: null });
  }

  async listAll(): Promise<OutboxEntry[]> {
    return [...this.rows.values()];
  }

  async hasEvent(eventId: string): Promise<boolean> {
    return [...this.rows.values()].some((r) => r.eventId === eventId);
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }

  async deleteByEventId(eventId: string): Promise<void> {
    for (const [id, row] of this.rows) {
      if (row.eventId === eventId) this.rows.delete(id);
    }
  }

  async recordFailure(id: string, error: string): Promise<void> {
    const row = this.rows.get(id);
    if (row) {
      this.rows.set(id, { ...row, attempts: row.attempts + 1, lastError: error });
    }
  }
}

export class FakeAccessTokens implements AccessTokenPort {
  /** accountId → token; missing means the grant is gone. */
  readonly tokens = new Map<string, string>();

  async getAccessToken({
    accountId,
  }: {
    provider: string;
    accountId: string;
  }): Promise<string | null> {
    return this.tokens.get(accountId) ?? null;
  }
}

/** Unmetered by default so existing tests are untouched; pin `limit` to gate. */
export class FakeEntitlements {
  limit = Number.POSITIVE_INFINITY;

  async maxConnections(): Promise<number> {
    return this.limit;
  }
}

export interface FakeSyncPorts extends SyncPorts {
  readonly connections: FakeConnectionRepository;
  readonly outbox: FakeOutboxRepository;
  /** Convenience alias for the single default provider in `providers`. */
  readonly provider: FakeProvider;
  readonly accessTokens: FakeAccessTokens;
  readonly entitlements: FakeEntitlements;
}

export function makeFakeSyncPorts(now = new Date("2026-08-07T12:00:00Z")): FakeSyncPorts {
  let n = 0;
  const provider = new FakeProvider();
  return {
    connections: new FakeConnectionRepository(),
    outbox: new FakeOutboxRepository(),
    provider,
    providers: [provider],
    accessTokens: new FakeAccessTokens(),
    entitlements: new FakeEntitlements(),
    newId: () => `sync_${++n}`,
    now: () => now,
  };
}

export const unavailable = (): Result<SyncPage, SyncError> =>
  err({
    type: "ProviderUnavailable",
    provider: "google",
    detail: "boom",
    message: "google could not be reached: boom",
  });
