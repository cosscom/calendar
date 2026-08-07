import {
  type InstallId,
  type Result,
  type UserId,
  err,
  ok,
} from "@/server/shared";
import type { AppInstall } from "@/server/apps/domain";

import {
  type ConnectionCalendar,
  type ExternalCalendar,
  type PushPayload,
  type SyncError,
  type WatchChannel,
} from "../../domain";
import {
  type Access,
  type AccessPort,
  type CalendarProviderPort,
  type CalendarStateRepository,
  type InstallationRepository,
  type OutboxEntry,
  type OutboxRepository,
  type SyncPage,
  type SyncPorts,
} from "../ports";

export class FakeInstallationRepository implements InstallationRepository {
  readonly installs = new Map<string, AppInstall>();

  async findById(id: InstallId): Promise<AppInstall | null> {
    return this.installs.get(id) ?? null;
  }

  async findByAccountId(accountId: string): Promise<AppInstall | null> {
    return (
      [...this.installs.values()].find((i) => i.accountId === accountId) ?? null
    );
  }

  async listByUser(userId: UserId): Promise<AppInstall[]> {
    return [...this.installs.values()].filter((i) => i.userId === userId);
  }

  async listActive(): Promise<AppInstall[]> {
    return [...this.installs.values()].filter((i) => i.status !== "revoked");
  }

  async countActiveMetered(userId: UserId): Promise<number> {
    return [...this.installs.values()].filter(
      (i) =>
        i.userId === userId && i.accountId !== null && i.status !== "revoked",
    ).length;
  }

  async save(install: AppInstall): Promise<void> {
    this.installs.set(install.id, install);
  }

  async delete(id: InstallId): Promise<void> {
    this.installs.delete(id);
  }
}

export class FakeCalendarStateRepository implements CalendarStateRepository {
  readonly calendars = new Map<string, ConnectionCalendar>();

  async listByInstall(installId: InstallId): Promise<ConnectionCalendar[]> {
    return [...this.calendars.values()].filter(
      (cc) => cc.installId === installId,
    );
  }

  async findByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null> {
    return (
      [...this.calendars.values()].find(
        (cc) => cc.watchChannelId === channelId,
      ) ?? null
    );
  }

  async findByCalendarId(calendarId: string): Promise<ConnectionCalendar | null> {
    return (
      [...this.calendars.values()].find((cc) => cc.calendarId === calendarId) ??
      null
    );
  }

  async save(calendar: ConnectionCalendar): Promise<void> {
    this.calendars.set(calendar.id, calendar);
  }

  async delete(id: string): Promise<void> {
    this.calendars.delete(id);
  }
}

/** Scripted provider: queue results per method, record calls. */
export class FakeProvider implements CalendarProviderPort {
  readonly provider: string = "google";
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
    _access: Access,
    externalCalendarId: string,
  ): Promise<Result<SyncPage, SyncError>> {
    this.calls.push(`fullSync:${externalCalendarId}`);
    const next = this.fullSyncResults.shift();
    if (!next) throw new Error("FakeProvider: no fullSync result queued");
    return next;
  }

  async deltaSync(
    _access: Access,
    externalCalendarId: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>> {
    this.calls.push(`deltaSync:${externalCalendarId}:${syncToken}`);
    const next = this.deltaSyncResults.shift();
    if (!next) throw new Error("FakeProvider: no deltaSync result queued");
    return next;
  }

  async watch(
    _access: Access,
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
    _access: Access,
    channelId: string,
  ): Promise<Result<null, SyncError>> {
    this.calls.push(`unwatch:${channelId}`);
    return ok(null);
  }

  async createEvent(
    _access: Access,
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
    _access: Access,
    externalCalendarId: string,
    externalId: string,
    payload: PushPayload,
  ): Promise<Result<{ etag: string | null }, SyncError>> {
    this.calls.push(`patchEvent:${externalCalendarId}:${externalId}`);
    this.pushedPayloads.push(payload);
    return this.patchResults.shift() ?? ok({ etag: "epush" });
  }

  async deleteEvent(
    _access: Access,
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

/**
 * `tokens` maps accountId → token; a missing entry reads as "grant gone".
 * Installs with no account (feeds) always get `none`, mirroring the real
 * AccessPort's arms.
 */
export class FakeAccessPort implements AccessPort {
  readonly tokens = new Map<string, string>();

  async access(install: AppInstall): Promise<Access | null> {
    if (install.accountId === null) return { kind: "none" };
    const token = this.tokens.get(install.accountId);
    return token ? { kind: "bearer", token } : null;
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
  readonly installs: FakeInstallationRepository;
  readonly calendars: FakeCalendarStateRepository;
  readonly outbox: FakeOutboxRepository;
  /** Convenience alias for the single default provider in `providers`. */
  readonly provider: FakeProvider;
  readonly access: FakeAccessPort;
  readonly entitlements: FakeEntitlements;
}

export function makeFakeSyncPorts(now = new Date("2026-08-07T12:00:00Z")): FakeSyncPorts {
  let n = 0;
  const provider = new FakeProvider();
  return {
    installs: new FakeInstallationRepository(),
    calendars: new FakeCalendarStateRepository(),
    outbox: new FakeOutboxRepository(),
    provider,
    providers: [provider],
    access: new FakeAccessPort(),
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
