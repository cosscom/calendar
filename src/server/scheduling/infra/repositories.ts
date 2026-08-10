/**
 * Drizzle implementations of the scheduling ports.
 *
 * These are the only files in the context that know SQL exists. They take a
 * `Db` so a test (or a future transaction) can hand in a different one; the
 * module-level instances at the bottom are the app's normal wiring.
 */

import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
// Cross-context on purpose: the outbox row must land in the SAME transaction
// as the event write, and infra may import anything (the dependency rule).
import { outbox } from "../../sync/infra/schema";
import {
  type CalendarId,
  type EventId,
  type Interval,
  type UserId,
} from "@/server/shared";

import {
  type ListEventsOptions,
  type CalendarRepository,
  type EventRepository,
  type PreferencesRepository,
} from "../application";
import {
  type Calendar,
  type Event,
  type UserPreferences,
} from "../domain";
import {
  toCalendar,
  toCalendarRow,
  toEvent,
  toEventRow,
  toPreferences,
  toPreferencesRow,
} from "./mappers";
import { calendars, events, userPreferences } from "./schema";

export class DrizzleCalendarRepository implements CalendarRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findById(id: CalendarId): Promise<Calendar | null> {
    const [row] = await this.db
      .select()
      .from(calendars)
      .where(eq(calendars.id, id))
      .limit(1);
    return row ? toCalendar(row) : null;
  }

  async listByOwner(ownerId: UserId): Promise<Calendar[]> {
    const rows = await this.db
      .select()
      .from(calendars)
      .where(eq(calendars.ownerId, ownerId))
      .orderBy(asc(calendars.createdAt), asc(calendars.id));
    return rows.map(toCalendar);
  }

  async findPrimaryByOwner(ownerId: UserId): Promise<Calendar | null> {
    // Oldest first, so a user who somehow has two (rows that predate the
    // unique index) always gets the same answer.
    const [row] = await this.db
      .select()
      .from(calendars)
      .where(
        and(eq(calendars.ownerId, ownerId), eq(calendars.isPrimary, true)),
      )
      .orderBy(asc(calendars.createdAt), asc(calendars.id))
      .limit(1);
    return row ? toCalendar(row) : null;
  }

  async insertPrimaryIfAbsent(calendar: Calendar): Promise<Calendar> {
    // `onConflictDoNothing` with no target covers both indexes that could
    // reject this row: the primary key and `calendars_owner_primary_idx`. The
    // second is the one that matters — it is what makes two concurrent first
    // page loads produce one calendar instead of two.
    const [inserted] = await this.db
      .insert(calendars)
      .values(toCalendarRow(calendar))
      .onConflictDoNothing()
      .returning();

    // Empty `returning()` means the conflict fired, i.e. somebody else's
    // calendar is already there. Read it back — theirs is the real one, and
    // both racers must agree on which.
    if (inserted) return toCalendar(inserted);

    const existing = await this.findPrimaryByOwner(calendar.ownerId);
    if (existing) return existing;

    // The index says this is unreachable: nothing conflicted on `owner_id`,
    // so the conflict was on the primary key, and that row must be readable.
    const [byId] = await this.db
      .select()
      .from(calendars)
      .where(eq(calendars.id, calendar.id))
      .limit(1);
    if (byId) return toCalendar(byId);

    throw new Error(
      `insertPrimaryIfAbsent: calendar ${calendar.id} neither inserted nor found`,
    );
  }

  async save(calendar: Calendar): Promise<void> {
    const row = toCalendarRow(calendar);
    await this.db
      .insert(calendars)
      .values(row)
      .onConflictDoUpdate({
        target: calendars.id,
        set: { name: row.name, color: row.color, kind: row.kind },
      });
  }

  async delete(id: CalendarId): Promise<void> {
    await this.db.delete(calendars).where(eq(calendars.id, id));
  }
}

export class DrizzleEventRepository implements EventRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findById(id: EventId): Promise<Event | null> {
    const [row] = await this.db
      .select()
      .from(events)
      .where(and(eq(events.id, id), isNull(events.deletedAt)))
      .limit(1);
    return row ? toEvent(row) : null;
  }

  async findByOrigin(
    provider: string,
    externalId: string,
  ): Promise<Event | null> {
    const [row] = await this.db
      .select()
      .from(events)
      .where(
        and(
          eq(events.provider, provider),
          eq(events.externalId, externalId),
          isNull(events.deletedAt),
        ),
      )
      .limit(1);
    return row ? toEvent(row) : null;
  }

  async listByCalendar(calendarId: CalendarId): Promise<Event[]> {
    const rows = await this.db
      .select()
      .from(events)
      .where(and(eq(events.calendarId, calendarId), isNull(events.deletedAt)))
      .orderBy(asc(events.startAt), asc(events.id));
    return rows.map(toEvent);
  }

  async listInRange(
    ownerId: UserId,
    range: Interval,
    options?: ListEventsOptions,
  ): Promise<Event[]> {
    // Half-open overlap, in SQL: the event starts before the range ends and
    // ends after the range starts. All-day rows compare the same way because
    // their exclusive end is already stored as an instant. A recurring
    // MASTER (rrule in extras) recurs past its own endAt, so it is unbounded
    // on the right — the component's expansion decides what actually shows.
    const conditions = [
      eq(events.ownerId, ownerId),
      isNull(events.deletedAt),
      lt(events.startAt, range.end),
      sql`(${events.endAt} > ${range.start} or ${events.extras} ? 'rrule')`,
    ];

    if (options?.calendarIds) {
      if (options.calendarIds.length === 0) return [];
      conditions.push(inArray(events.calendarId, [...options.calendarIds]));
    }

    const rows = await this.db
      .select()
      .from(events)
      .where(and(...conditions))
      .orderBy(asc(events.startAt), asc(events.id));
    return rows.map(toEvent);
  }

  async save(event: Event): Promise<void> {
    const row = toEventRow(event);
    await this.db
      .insert(events)
      .values(row)
      .onConflictDoUpdate({
        target: events.id,
        set: {
          calendarId: row.calendarId,
          title: row.title,
          description: row.description,
          color: row.color,
          extras: row.extras,
          allDay: row.allDay,
          startAt: row.startAt,
          endAt: row.endAt,
          startOffset: row.startOffset,
          endOffset: row.endOffset,
          provider: row.provider,
          externalId: row.externalId,
          etag: row.etag,
          deletedAt: row.deletedAt,
        },
      });
  }

  async saveWithOutbox(event: Event): Promise<void> {
    const row = toEventRow(event);
    await this.db.transaction(async (tx) => {
      await tx
        .insert(events)
        .values(row)
        .onConflictDoUpdate({
          target: events.id,
          set: {
            calendarId: row.calendarId,
            title: row.title,
            description: row.description,
            color: row.color,
            extras: row.extras,
            allDay: row.allDay,
            startAt: row.startAt,
            endAt: row.endAt,
            startOffset: row.startOffset,
            endOffset: row.endOffset,
            provider: row.provider,
            externalId: row.externalId,
            etag: row.etag,
            deletedAt: row.deletedAt,
          },
        });
      await enqueueOutbox(tx, event.id);
    });
  }

  async tombstoneWithOutbox(id: EventId): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(events)
        .set({ deletedAt: new Date() })
        .where(eq(events.id, id));
      await enqueueOutbox(tx, id);
    });
  }

  async delete(id: EventId): Promise<void> {
    await this.db.delete(events).where(eq(events.id, id));
  }

  async findAnyById(
    id: EventId,
  ): Promise<{ event: Event; deleted: boolean } | null> {
    const [row] = await this.db
      .select()
      .from(events)
      .where(eq(events.id, id))
      .limit(1);
    return row ? { event: toEvent(row), deleted: row.deletedAt !== null } : null;
  }

  async listUpdatedSince(
    since: Date | null,
    limit: number,
  ): Promise<Array<{ event: Event; deleted: boolean; updatedAt: Date }>> {
    const rows = await this.db
      .select()
      .from(events)
      .where(since ? gt(events.updatedAt, since) : undefined)
      .orderBy(asc(events.updatedAt), asc(events.id))
      .limit(limit);
    return rows.map((row) => ({
      event: toEvent(row),
      deleted: row.deletedAt !== null,
      updatedAt: row.updatedAt,
    }));
  }

  async getUpdatedAt(id: EventId): Promise<Date | null> {
    const [row] = await this.db
      .select({ updatedAt: events.updatedAt })
      .from(events)
      .where(eq(events.id, id))
      .limit(1);
    return row?.updatedAt ?? null;
  }
}

/** Idempotent per event; a re-enqueue resets the retry counter. */
async function enqueueOutbox(
  tx: Pick<Db, "insert">,
  eventId: string,
): Promise<void> {
  await tx
    .insert(outbox)
    .values({ id: crypto.randomUUID(), eventId })
    .onConflictDoUpdate({
      target: outbox.eventId,
      set: { attempts: 0, lastError: null, updatedAt: sql`now()` },
    });
}

export class DrizzlePreferencesRepository implements PreferencesRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async find(userId: UserId): Promise<UserPreferences | null> {
    const [row] = await this.db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);
    return row ? toPreferences(row) : null;
  }

  async save(preferences: UserPreferences): Promise<void> {
    const row = toPreferencesRow(preferences);
    await this.db
      .insert(userPreferences)
      .values(row)
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          defaultCalendarId: row.defaultCalendarId,
          onboardedAt: row.onboardedAt,
          displayTimeZone: row.displayTimeZone,
          secondaryTimeZones: row.secondaryTimeZones,
          weekStartsOn: row.weekStartsOn,
          showWeekends: row.showWeekends,
          showDeclinedEvents: row.showDeclinedEvents,
          keymap: row.keymap,
        },
      });
  }
}

/** The ports as the app runs them, on the shared pool. */
export const drizzleSchedulingPorts = (db: Db = defaultDb) => ({
  calendars: new DrizzleCalendarRepository(db),
  events: new DrizzleEventRepository(db),
  preferences: new DrizzlePreferencesRepository(db),
});
