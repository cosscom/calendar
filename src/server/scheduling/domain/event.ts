/**
 * `Event` — the core entity, mirroring the component's `CalEvent`
 * (`packages/kloq/src/lib/calendar-types.ts`).
 *
 * The union discriminates on `allDay`, exactly as the component's does:
 *
 *  - **timed**: `start`/`end` are offset-qualified instants
 *    (`"2026-08-07T09:00:00+01:00"`). `end` is strictly after `start`.
 *  - **all-day**: `start`/`end` are date-only (`"2026-08-07"`) and **`end` is
 *    EXCLUSIVE** — RFC 5545's date-only `DTEND` convention, so a single-day
 *    event is `start: "…-07", end: "…-08"`.
 *
 * Keeping the same shape server-side means the persistence adapter is a
 * mapping, not a translation: there is exactly one place (`infra/mappers`)
 * where a row becomes one of these, and nowhere that an inclusive end exists.
 *
 * The component's richer optional fields (attendees, reminders, rrule,
 * location…) are deliberately not stored yet — milestone 2 ships the fields
 * the standalone calendar round-trips, and adding a nullable column later is
 * cheaper than shipping half-persisted semantics now.
 */

import {
  type CalendarId,
  type DateOnly,
  type EventId,
  type Instant,
  type Interval,
  type Result,
  type UserId,
  dateOnlyAfter,
  err,
  isDateOnly,
  ok,
  parseInstant,
} from "@/server/shared";

import { type CalendarColor } from "./calendar";
import {
  type DomainError,
  eventNotFound,
  invalidInterval,
  invalidTitle,
  malformedInstant,
  mixedInstantKinds,
  syncedEventReadOnly,
} from "./errors";
import { type EventOrigin, isSyncedOrigin, localOrigin } from "./origin";

interface EventCore {
  readonly id: EventId;
  readonly calendarId: CalendarId;
  readonly ownerId: UserId;
  readonly title: string;
  readonly description?: string;
  /** Absent means "inherit the calendar's colour" — the component's rule. */
  readonly color?: CalendarColor;
  readonly origin: EventOrigin;
}

export interface TimedEvent extends EventCore {
  readonly allDay: false;
  readonly start: Instant;
  readonly end: Instant;
}

export interface AllDayEvent extends EventCore {
  readonly allDay: true;
  readonly start: DateOnly;
  /** EXCLUSIVE. A one-day event ends on the following date. */
  readonly end: DateOnly;
}

export type Event = TimedEvent | AllDayEvent;

/** The "when" half of an event, as the only unit in which it may be changed. */
export type EventWhen =
  | { readonly allDay: false; readonly start: Instant; readonly end: Instant }
  | { readonly allDay: true; readonly start: DateOnly; readonly end: DateOnly };

export interface NewEventInput {
  readonly id: EventId;
  readonly calendarId: CalendarId;
  readonly ownerId: UserId;
  readonly title: string;
  readonly description?: string;
  readonly color?: CalendarColor;
  readonly when: EventWhen;
  readonly origin?: EventOrigin;
}

/**
 * A partial edit. `when` moves as a unit — a patch cannot set `start` without
 * `end`, because "make this all-day" and "move the start" would otherwise be
 * the same shape and the union would stop meaning anything.
 */
export interface EventPatch {
  readonly title?: string;
  /** `null` clears the description. */
  readonly description?: string | null;
  /** `null` clears the colour (back to inheriting the calendar's). */
  readonly color?: CalendarColor | null;
  readonly calendarId?: CalendarId;
  readonly when?: EventWhen;
}

/* ────────────────────────────── invariants ────────────────────────────── */

/**
 * The single interval rule, in one place: both instants must be the same
 * flavour, both parseable, and `end` strictly after `start`.
 *
 * All-day and timed share it because the exclusive end makes them the same
 * rule: a one-day banner is `["…-07", "…-08")`, which is "end after start"
 * once you read the pair as half-open. `start === end` is rejected for both —
 * a zero-length event has nothing to draw.
 */
export function validateWhen(when: EventWhen): Result<EventWhen, DomainError> {
  const { start, end } = when;

  const startIsDate = isDateOnly(start);
  const endIsDate = isDateOnly(end);

  if (when.allDay) {
    if (!startIsDate) return err(malformedInstant(start));
    if (!endIsDate) return err(malformedInstant(end));
  } else {
    // A timed event whose instants are bare dates is the all-day arm wearing
    // the wrong tag — catch it here rather than storing an ambiguous row.
    if (startIsDate || endIsDate) return err(mixedInstantKinds(start, end));
  }

  let startAt: Date;
  let endAt: Date;
  try {
    startAt = parseInstant(start);
  } catch {
    return err(malformedInstant(start));
  }
  try {
    endAt = parseInstant(end);
  } catch {
    return err(malformedInstant(end));
  }

  if (endAt.getTime() <= startAt.getTime()) {
    return err(invalidInterval(start, end));
  }

  return ok(when);
}

/**
 * Is this event writable by its owner right now?
 *
 * TEMPORARY GUARD (milestone 2/3), removed in milestone 4. PLAN.app.md is
 * explicit that synced events are *meant* to be editable — an edit will mark
 * the event dirty and enqueue an outbound push. Until that outbox exists,
 * accepting an edit we cannot propagate would quietly desync the user's
 * Google calendar, so the domain refuses it. Delete this function (and its
 * error) when the outbox ships; nothing else here assumes read-only.
 */
export function assertEditable(event: Event): Result<Event, DomainError> {
  if (isSyncedOrigin(event.origin)) {
    return err(syncedEventReadOnly(event.id, event.origin.provider));
  }
  return ok(event);
}

/** Ownership, checked on the entity itself so no use case can skip it. */
export function assertOwnsEvent(
  event: Event,
  callerId: UserId,
): Result<Event, DomainError> {
  // Deliberately "not found" rather than "not yours": a caller who does not
  // own an event must not learn that it exists.
  return event.ownerId === callerId ? ok(event) : err(eventNotFound(event.id));
}

function validateTitle(title: string): Result<string, DomainError> {
  const trimmed = title.trim();
  return trimmed.length === 0 ? err(invalidTitle()) : ok(trimmed);
}

/* ───────────────────────────── constructors ───────────────────────────── */

export function makeEvent(input: NewEventInput): Result<Event, DomainError> {
  const title = validateTitle(input.title);
  if (!title.ok) return title;

  const when = validateWhen(input.when);
  if (!when.ok) return when;

  const core = {
    id: input.id,
    calendarId: input.calendarId,
    ownerId: input.ownerId,
    title: title.value,
    ...(input.description !== undefined && input.description !== ""
      ? { description: input.description }
      : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
    origin: input.origin ?? localOrigin(),
  };

  return ok(
    when.value.allDay
      ? { ...core, allDay: true, start: when.value.start, end: when.value.end }
      : { ...core, allDay: false, start: when.value.start, end: when.value.end },
  );
}

/**
 * Apply a patch, re-checking every invariant the patch could break. Returns a
 * new entity — nothing here mutates.
 */
export function applyPatch(
  event: Event,
  patch: EventPatch,
): Result<Event, DomainError> {
  const editable = assertEditable(event);
  if (!editable.ok) return editable;

  let title = event.title;
  if (patch.title !== undefined) {
    const t = validateTitle(patch.title);
    if (!t.ok) return t;
    title = t.value;
  }

  let when: EventWhen = event.allDay
    ? { allDay: true, start: event.start, end: event.end }
    : { allDay: false, start: event.start, end: event.end };
  if (patch.when !== undefined) {
    const w = validateWhen(patch.when);
    if (!w.ok) return w;
    when = w.value;
  }

  const description =
    patch.description === undefined
      ? event.description
      : patch.description === null || patch.description === ""
        ? undefined
        : patch.description;

  const color =
    patch.color === undefined
      ? event.color
      : patch.color === null
        ? undefined
        : patch.color;

  const core = {
    id: event.id,
    calendarId: patch.calendarId ?? event.calendarId,
    ownerId: event.ownerId,
    title,
    ...(description !== undefined ? { description } : {}),
    ...(color !== undefined ? { color } : {}),
    origin: event.origin,
  };

  return ok(
    when.allDay
      ? { ...core, allDay: true, start: when.start, end: when.end }
      : { ...core, allDay: false, start: when.start, end: when.end },
  );
}

/**
 * Deletion is a domain decision, not just a repository call — same temporary
 * synced-origin guard as an edit.
 */
export function assertDeletable(event: Event): Result<Event, DomainError> {
  return assertEditable(event);
}

/* ─────────────────────────────── queries ─────────────────────────────── */

/**
 * The half-open absolute interval an event occupies.
 *
 * All-day events are anchored at UTC midnight, matching `parseInstant`. That
 * is a deliberate simplification for range *queries*: a date-only event has no
 * zone, so any anchor is arbitrary, and UTC is the one the component's own
 * serialisation already implies. It costs at most a day of slack at a range
 * edge, which a caller fetching a visible week never notices.
 */
export function eventInterval(event: Event): Interval {
  return { start: parseInstant(event.start), end: parseInstant(event.end) };
}

/** Does the event overlap `[start, end)`? Both sides are half-open. */
export function overlapsRange(event: Event, range: Interval): boolean {
  const i = eventInterval(event);
  return i.start < range.end && range.start < i.end;
}

/** The exclusive end for an all-day event spanning `days` days from `start`. */
export const allDayEndFor = (start: DateOnly, days = 1): DateOnly =>
  dateOnlyAfter(start, days);

export const isAllDay = (event: Event): event is AllDayEvent => event.allDay;
export const isTimed = (event: Event): event is TimedEvent => !event.allDay;
