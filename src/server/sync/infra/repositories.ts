import { asc, eq, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import { asCalendarId, asInstallId, type InstallId } from "@/server/shared";

import {
  type CalendarStateRepository,
  type OutboxEntry,
  type OutboxRepository,
} from "../application";
import { type ConnectionCalendar } from "../domain";
import {
  type ConnectionCalendarRow,
  connectionCalendars,
  outbox,
} from "./schema";

function toConnectionCalendar(row: ConnectionCalendarRow): ConnectionCalendar {
  return {
    id: row.id,
    installId: asInstallId(row.installId),
    externalCalendarId: row.externalCalendarId,
    calendarId: asCalendarId(row.calendarId),
    syncToken: row.syncToken,
    watchChannelId: row.watchChannelId,
    watchResourceId: row.watchResourceId,
    watchExpiresAt: row.watchExpiresAt,
    watchToken: row.watchToken,
    lastSyncedAt: row.lastSyncedAt,
  };
}

export class DrizzleCalendarStateRepository implements CalendarStateRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async listByInstall(installId: InstallId): Promise<ConnectionCalendar[]> {
    const rows = await this.db
      .select()
      .from(connectionCalendars)
      .where(eq(connectionCalendars.installId, installId))
      .orderBy(asc(connectionCalendars.createdAt), asc(connectionCalendars.id));
    return rows.map(toConnectionCalendar);
  }

  async findByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null> {
    const [row] = await this.db
      .select()
      .from(connectionCalendars)
      .where(eq(connectionCalendars.watchChannelId, channelId))
      .limit(1);
    return row ? toConnectionCalendar(row) : null;
  }

  async findByCalendarId(calendarId: string): Promise<ConnectionCalendar | null> {
    const [row] = await this.db
      .select()
      .from(connectionCalendars)
      .where(eq(connectionCalendars.calendarId, calendarId))
      .limit(1);
    return row ? toConnectionCalendar(row) : null;
  }

  async save(calendar: ConnectionCalendar): Promise<void> {
    await this.db
      .insert(connectionCalendars)
      .values({
        id: calendar.id,
        installId: calendar.installId,
        externalCalendarId: calendar.externalCalendarId,
        calendarId: calendar.calendarId,
        syncToken: calendar.syncToken,
        watchChannelId: calendar.watchChannelId,
        watchResourceId: calendar.watchResourceId,
        watchExpiresAt: calendar.watchExpiresAt,
        watchToken: calendar.watchToken,
        lastSyncedAt: calendar.lastSyncedAt,
      })
      .onConflictDoUpdate({
        target: connectionCalendars.id,
        set: {
          syncToken: calendar.syncToken,
          watchChannelId: calendar.watchChannelId,
          watchResourceId: calendar.watchResourceId,
          watchExpiresAt: calendar.watchExpiresAt,
          watchToken: calendar.watchToken,
          lastSyncedAt: calendar.lastSyncedAt,
        },
      });
  }

  async delete(id: string): Promise<void> {
    await this.db
      .delete(connectionCalendars)
      .where(eq(connectionCalendars.id, id));
  }
}

export class DrizzleOutboxRepository implements OutboxRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async listAll(): Promise<OutboxEntry[]> {
    const rows = await this.db
      .select()
      .from(outbox)
      .orderBy(asc(outbox.createdAt), asc(outbox.id));
    return rows.map((row) => ({
      id: row.id,
      eventId: row.eventId,
      attempts: row.attempts,
      lastError: row.lastError,
    }));
  }

  async hasEvent(eventId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: outbox.id })
      .from(outbox)
      .where(eq(outbox.eventId, eventId))
      .limit(1);
    return Boolean(row);
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(outbox).where(eq(outbox.id, id));
  }

  async deleteByEventId(eventId: string): Promise<void> {
    await this.db.delete(outbox).where(eq(outbox.eventId, eventId));
  }

  async recordFailure(id: string, error: string): Promise<void> {
    await this.db
      .update(outbox)
      .set({ attempts: sql`${outbox.attempts} + 1`, lastError: error })
      .where(eq(outbox.id, id));
  }
}
