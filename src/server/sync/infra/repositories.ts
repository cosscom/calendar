import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import {
  type ConnectionId,
  type UserId,
  asCalendarId,
  asConnectionId,
  asUserId,
} from "@/server/shared";

import {
  type ConnectionRepository,
  type OutboxEntry,
  type OutboxRepository,
} from "../application";
import {
  type CalendarConnection,
  type ConnectionCalendar,
  type ConnectionStatus,
} from "../domain";
import {
  type CalendarConnectionRow,
  type ConnectionCalendarRow,
  calendarConnections,
  connectionCalendars,
  outbox,
} from "./schema";

function toConnection(row: CalendarConnectionRow): CalendarConnection {
  return {
    id: asConnectionId(row.id),
    userId: asUserId(row.userId),
    provider: row.provider,
    accountId: row.accountId,
    accountLabel: row.accountLabel,
    status: row.status as ConnectionStatus,
    lastError: row.lastError,
  };
}

function toConnectionCalendar(row: ConnectionCalendarRow): ConnectionCalendar {
  return {
    id: row.id,
    connectionId: asConnectionId(row.connectionId),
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

export class DrizzleConnectionRepository implements ConnectionRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findById(id: ConnectionId): Promise<CalendarConnection | null> {
    const [row] = await this.db
      .select()
      .from(calendarConnections)
      .where(eq(calendarConnections.id, id))
      .limit(1);
    return row ? toConnection(row) : null;
  }

  async findByAccountId(accountId: string): Promise<CalendarConnection | null> {
    const [row] = await this.db
      .select()
      .from(calendarConnections)
      .where(eq(calendarConnections.accountId, accountId))
      .limit(1);
    return row ? toConnection(row) : null;
  }

  async listByUser(userId: UserId): Promise<CalendarConnection[]> {
    const rows = await this.db
      .select()
      .from(calendarConnections)
      .where(eq(calendarConnections.userId, userId))
      .orderBy(asc(calendarConnections.createdAt), asc(calendarConnections.id));
    return rows.map(toConnection);
  }

  async listActive(): Promise<CalendarConnection[]> {
    const rows = await this.db
      .select()
      .from(calendarConnections)
      .where(
        inArray(calendarConnections.status, ["active", "expired", "error"]),
      )
      .orderBy(asc(calendarConnections.createdAt), asc(calendarConnections.id));
    return rows.map(toConnection);
  }

  async countActiveAuthed(userId: UserId): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(calendarConnections)
      .where(
        and(
          eq(calendarConnections.userId, userId),
          isNotNull(calendarConnections.accountId),
          ne(calendarConnections.status, "revoked"),
        ),
      );
    return row?.count ?? 0;
  }

  async save(connection: CalendarConnection): Promise<void> {
    await this.db
      .insert(calendarConnections)
      .values({
        id: connection.id,
        userId: connection.userId,
        provider: connection.provider,
        accountId: connection.accountId,
        accountLabel: connection.accountLabel,
        status: connection.status,
        lastError: connection.lastError,
      })
      .onConflictDoUpdate({
        target: calendarConnections.id,
        set: {
          accountLabel: connection.accountLabel,
          status: connection.status,
          lastError: connection.lastError,
        },
      });
  }

  async delete(id: ConnectionId): Promise<void> {
    await this.db
      .delete(calendarConnections)
      .where(eq(calendarConnections.id, id));
  }

  async listCalendars(connectionId: ConnectionId): Promise<ConnectionCalendar[]> {
    const rows = await this.db
      .select()
      .from(connectionCalendars)
      .where(eq(connectionCalendars.connectionId, connectionId))
      .orderBy(asc(connectionCalendars.createdAt), asc(connectionCalendars.id));
    return rows.map(toConnectionCalendar);
  }

  async findCalendarByWatchChannel(
    channelId: string,
  ): Promise<ConnectionCalendar | null> {
    const [row] = await this.db
      .select()
      .from(connectionCalendars)
      .where(and(eq(connectionCalendars.watchChannelId, channelId)))
      .limit(1);
    return row ? toConnectionCalendar(row) : null;
  }

  async findCalendarByCalendarId(
    calendarId: string,
  ): Promise<ConnectionCalendar | null> {
    const [row] = await this.db
      .select()
      .from(connectionCalendars)
      .where(eq(connectionCalendars.calendarId, calendarId))
      .limit(1);
    return row ? toConnectionCalendar(row) : null;
  }

  async saveCalendar(calendar: ConnectionCalendar): Promise<void> {
    await this.db
      .insert(connectionCalendars)
      .values({
        id: calendar.id,
        connectionId: calendar.connectionId,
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

  async deleteCalendar(id: string): Promise<void> {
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
