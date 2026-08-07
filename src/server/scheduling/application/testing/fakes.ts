/**
 * In-memory port implementations for the use-case tests.
 *
 * Test-only by placement: nothing under `testing/` is exported from
 * `application/index.ts` or `scheduling/index.ts`, so it cannot reach
 * production code. They are deliberately dumb — a Map and a filter — because
 * a fake clever enough to have bugs stops being a test double.
 */

import {
  type CalendarId,
  type EventId,
  type Interval,
  type UserId,
  parseInstant,
} from "@/server/shared";

import {
  type Calendar,
  type Event,
  type UserPreferences,
  overlapsRange,
} from "../../domain";
import {
  type CalendarRepository,
  type EventRepository,
  type ListEventsOptions,
  type PreferencesRepository,
  type SchedulingPorts,
} from "../ports";

export class FakeCalendarRepository implements CalendarRepository {
  readonly rows = new Map<string, Calendar>();

  async findById(id: CalendarId): Promise<Calendar | null> {
    return this.rows.get(id) ?? null;
  }

  async listByOwner(ownerId: UserId): Promise<Calendar[]> {
    return [...this.rows.values()].filter((c) => c.ownerId === ownerId);
  }

  async findPrimaryByOwner(ownerId: UserId): Promise<Calendar | null> {
    return (
      [...this.rows.values()].find(
        (c) => c.ownerId === ownerId && c.isPrimary,
      ) ?? null
    );
  }

  /**
   * The fake's version of the partial unique index. The check and the write
   * are in one synchronous block on purpose: JavaScript cannot interleave
   * another `await`ing caller between them, which is exactly the atomicity the
   * real index buys, so a concurrency test over these fakes asks a real
   * question. (What it cannot model is two *processes* — that is what the
   * Drizzle-backed test in `infra/` is for.)
   */
  async insertPrimaryIfAbsent(calendar: Calendar): Promise<Calendar> {
    const existing = [...this.rows.values()].find(
      (c) => c.ownerId === calendar.ownerId && c.isPrimary,
    );
    if (existing) return existing;
    this.rows.set(calendar.id, calendar);
    return calendar;
  }

  async save(calendar: Calendar): Promise<void> {
    this.rows.set(calendar.id, calendar);
  }

  async delete(id: CalendarId): Promise<void> {
    this.rows.delete(id);
  }
}

export class FakeEventRepository implements EventRepository {
  readonly rows = new Map<string, Event>();
  /** Event ids marked for outbound push — the fake's outbox. */
  readonly outbox = new Set<string>();
  readonly tombstoned = new Set<string>();
  private readonly updatedAt = new Map<string, Date>();
  private tick = 0;

  private touch(id: string) {
    this.updatedAt.set(id, new Date(1_700_000_000_000 + ++this.tick * 1000));
  }

  async findById(id: EventId): Promise<Event | null> {
    if (this.tombstoned.has(id)) return null;
    return this.rows.get(id) ?? null;
  }

  async findAnyById(
    id: EventId,
  ): Promise<{ event: Event; deleted: boolean } | null> {
    const event = this.rows.get(id);
    return event ? { event, deleted: this.tombstoned.has(id) } : null;
  }

  async saveWithOutbox(event: Event): Promise<void> {
    await this.save(event);
    this.outbox.add(event.id);
  }

  async tombstoneWithOutbox(id: EventId): Promise<void> {
    this.tombstoned.add(id);
    this.outbox.add(id);
    this.touch(id);
  }

  async getUpdatedAt(id: EventId): Promise<Date | null> {
    return this.updatedAt.get(id) ?? null;
  }

  async listUpdatedSince(
    since: Date | null,
    limit: number,
  ): Promise<Array<{ event: Event; deleted: boolean; updatedAt: Date }>> {
    return [...this.rows.values()]
      .map((event) => ({
        event,
        deleted: this.tombstoned.has(event.id),
        updatedAt: this.updatedAt.get(event.id) ?? new Date(0),
      }))
      .filter((r) => !since || r.updatedAt > since)
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
  }

  async findByOrigin(
    provider: string,
    externalId: string,
  ): Promise<Event | null> {
    return (
      [...this.rows.values()].find(
        (e) =>
          e.origin.type === "synced" &&
          e.origin.provider === provider &&
          e.origin.externalId === externalId,
      ) ?? null
    );
  }

  async listByCalendar(calendarId: CalendarId): Promise<Event[]> {
    return [...this.rows.values()].filter(
      (e) => e.calendarId === calendarId && !this.tombstoned.has(e.id),
    );
  }

  async listInRange(
    ownerId: UserId,
    range: Interval,
    options?: ListEventsOptions,
  ): Promise<Event[]> {
    return [...this.rows.values()].filter(
      (e) =>
        e.ownerId === ownerId &&
        !this.tombstoned.has(e.id) &&
        (overlapsRange(e, range) ||
          // recurring masters are right-unbounded, same as the SQL query
          (e.extras?.rrule !== undefined &&
            parseInstant(e.start) < range.end)) &&
        (!options?.calendarIds ||
          options.calendarIds.includes(e.calendarId)),
    );
  }

  async save(event: Event): Promise<void> {
    this.rows.set(event.id, event);
    this.touch(event.id);
  }

  async delete(id: EventId): Promise<void> {
    this.rows.delete(id);
    this.tombstoned.delete(id);
  }
}

export class FakePreferencesRepository implements PreferencesRepository {
  readonly rows = new Map<string, UserPreferences>();

  async find(userId: UserId): Promise<UserPreferences | null> {
    return this.rows.get(userId) ?? null;
  }

  async save(preferences: UserPreferences): Promise<void> {
    this.rows.set(preferences.userId, preferences);
  }
}

export interface FakePorts extends SchedulingPorts {
  readonly calendars: FakeCalendarRepository;
  readonly events: FakeEventRepository;
  readonly preferences: FakePreferencesRepository;
}

/** Ids are sequential so assertions can name them. */
export function makeFakePorts(): FakePorts {
  let n = 0;
  return {
    calendars: new FakeCalendarRepository(),
    events: new FakeEventRepository(),
    preferences: new FakePreferencesRepository(),
    newId: () => `id_${++n}`,
  };
}
