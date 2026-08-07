/**
 * The ports the scheduling use cases depend on.
 *
 * Declared here, in the application layer, and implemented in `infra/` — the
 * dependency arrow points inward. Nothing in this file knows Drizzle exists;
 * the tests substitute in-memory fakes (`application/testing/fakes.ts`) and
 * exercise the same contract.
 *
 * Repositories speak in **domain types only**. Row shapes stop at the mapper
 * inside `infra/`.
 */

import {
  type CalendarId,
  type EventId,
  type Interval,
  type UserId,
} from "@/server/shared";

import {
  type Calendar,
  type Event,
  type UserPreferences,
} from "../domain";

export interface CalendarRepository {
  findById(id: CalendarId): Promise<Calendar | null>;
  /** Every calendar the user owns, in a stable order (creation order). */
  listByOwner(ownerId: UserId): Promise<Calendar[]>;
  /**
   * The user's primary (provisioned) calendar — the fallback when preferences
   * name no default. There is at most one after `ensureUserProvisioned`, and
   * the storage layer enforces it; if several somehow exist, the oldest wins
   * so the answer is stable.
   */
  findPrimaryByOwner(ownerId: UserId): Promise<Calendar | null>;
  /**
   * Insert `calendar` as the owner's primary calendar, or — if one already
   * exists — leave it alone. Returns whichever calendar is now the owner's
   * primary one, so the caller never has to re-read to find out who won.
   *
   * This is a port method rather than a read-then-`save` in the use case
   * because "at most one primary calendar per owner" is a *storage-level*
   * guarantee: any check the application makes can be overtaken between its
   * read and its write by a concurrent first page load. The Drizzle
   * implementation leans on a partial unique index and `ON CONFLICT DO
   * NOTHING`; the contract every implementation owes is that N concurrent
   * calls for one owner produce exactly one calendar and all N return it.
   */
  insertPrimaryIfAbsent(calendar: Calendar): Promise<Calendar>;
  /** Insert or replace by id. */
  save(calendar: Calendar): Promise<void>;
  /** Hard delete; events cascade. Used when a mirror is disconnected. */
  delete(id: CalendarId): Promise<void>;
}

export interface ListEventsOptions {
  /** Restrict to these calendars. Absent means every calendar the user owns. */
  readonly calendarIds?: readonly CalendarId[];
}

export interface EventRepository {
  findById(id: EventId): Promise<Event | null>;
  /** Like `findById` but including tombstoned rows — the drain's read. */
  findAnyById(id: EventId): Promise<{ event: Event; deleted: boolean } | null>;
  /** Lookup by synced origin — how inbound sync finds the row to upsert. */
  findByOrigin(provider: string, externalId: string): Promise<Event | null>;
  /** Every event in one calendar — inbound sync's full-resync reconcile. */
  listByCalendar(calendarId: CalendarId): Promise<Event[]>;
  /**
   * Events belonging to `ownerId` that overlap the half-open range.
   *
   * Overlap, not containment: an event that starts before the range and ends
   * inside it is visible in that range and must come back. All-day events are
   * compared with their exclusive end, so a one-day banner on the 7th does not
   * appear in a range that starts on the 8th.
   */
  listInRange(
    ownerId: UserId,
    range: Interval,
    options?: ListEventsOptions,
  ): Promise<Event[]>;
  /** Insert or replace by id. */
  save(event: Event): Promise<void>;
  /**
   * Save AND mark the event as needing an outbound push, atomically — the
   * contract behind PLAN.app.md's "the change and the outbox row in the same
   * transaction". Enqueueing is idempotent per event (bursts coalesce).
   */
  saveWithOutbox(event: Event): Promise<void>;
  /**
   * Tombstone (set `deletedAt`) and enqueue the push, atomically. The row is
   * hard-deleted by the drain once the provider acks, so a failed push can't
   * resurrect the event — reads already exclude tombstones.
   */
  tombstoneWithOutbox(id: EventId): Promise<void>;
  /** Hard delete — local events, and the drain's post-ack cleanup. */
  delete(id: EventId): Promise<void>;
  /** Row `updated_at` — the local half of the LWW conflict comparison. */
  getUpdatedAt(id: EventId): Promise<Date | null>;
  /**
   * Rows (tombstones included) whose `updated_at` is strictly after `since`,
   * oldest first — the People projection sweep's cursor read. Null = epoch.
   */
  listUpdatedSince(
    since: Date | null,
    limit: number,
  ): Promise<Array<{ event: Event; deleted: boolean; updatedAt: Date }>>;
}

export interface PreferencesRepository {
  find(userId: UserId): Promise<UserPreferences | null>;
  save(preferences: UserPreferences): Promise<void>;
}

/**
 * Everything a use case needs, in one bag: the three repositories plus the
 * two ambient effects (`newId`, `clock`) that would otherwise make the layer
 * impure. Injected rather than imported so a test can make ids deterministic.
 */
export interface SchedulingPorts {
  readonly calendars: CalendarRepository;
  readonly events: EventRepository;
  readonly preferences: PreferencesRepository;
  readonly newId: () => string;
}
