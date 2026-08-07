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
  syncedEventMoveUnsupported,
} from "./errors";
import { type EventOrigin, isSyncedOrigin, localOrigin } from "./origin";

export interface EventAttendee {
  readonly email: string;
  readonly name?: string;
  readonly status?: string;
  readonly optional?: boolean;
}

export interface EventReminder {
  readonly minutesBefore: number;
  readonly method?: string;
}

/**
 * Everything an event carries beyond title/when/colour, mirroring the
 * component's optional `CalEvent` fields. One bag, replaced as a unit by a
 * patch: the client merges, the server stores — no per-field null dance.
 * `exdates` and `recurrenceId` are how recurrence edits survive a reload
 * ("delete this occurrence" is an exdate on the master; a detached
 * occurrence carries `recurrenceId`).
 */
export interface EventExtras {
  readonly location?: string;
  readonly meetingUrl?: string;
  readonly organizer?: string;
  readonly attendees?: readonly EventAttendee[];
  readonly reminders?: readonly EventReminder[];
  readonly busy?: boolean;
  readonly rrule?: string;
  readonly exdates?: readonly string[];
  readonly recurrenceId?: string;
  readonly timeZone?: string;
}

interface EventCore {
  readonly id: EventId;
  readonly calendarId: CalendarId;
  readonly ownerId: UserId;
  readonly title: string;
  readonly description?: string;
  /** Absent means "inherit the calendar's colour" — the component's rule. */
  readonly color?: CalendarColor;
  readonly extras?: EventExtras;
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
  readonly extras?: EventExtras;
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
  /** Replaced as a unit (the client merges); `null` clears everything. */
  readonly extras?: EventExtras | null;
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
 * The one edit a synced event still refuses: moving it to a different
 * calendar. Upstream that's a Google `move` call with its own semantics —
 * until an adapter supports it, accepting the move would strand the event
 * (edits pushed to the OLD calendar). Everything else is editable; the
 * outbox propagates it.
 */
export function assertCalendarMoveAllowed(
  event: Event,
  targetCalendarId: CalendarId,
): Result<Event, DomainError> {
  if (
    isSyncedOrigin(event.origin) &&
    targetCalendarId !== event.calendarId
  ) {
    return err(syncedEventMoveUnsupported(event.id, event.origin.provider));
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

/** Empty-of-content bags collapse to "no extras" so absence stays meaningful. */
export function normalizeExtras(
  extras: EventExtras | undefined,
): EventExtras | undefined {
  if (!extras) return undefined;
  const cleaned = Object.fromEntries(
    Object.entries(extras).filter(
      ([, value]) =>
        value !== undefined &&
        value !== "" &&
        !(Array.isArray(value) && value.length === 0),
    ),
  ) as EventExtras;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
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
    ...(normalizeExtras(input.extras) ? { extras: normalizeExtras(input.extras) } : {}),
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
  if (patch.calendarId !== undefined) {
    const move = assertCalendarMoveAllowed(event, patch.calendarId);
    if (!move.ok) return move;
  }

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

  const extras =
    patch.extras === undefined
      ? event.extras
      : patch.extras === null
        ? undefined
        : normalizeExtras(patch.extras);

  const core = {
    id: event.id,
    calendarId: patch.calendarId ?? event.calendarId,
    ownerId: event.ownerId,
    title,
    ...(description !== undefined ? { description } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(extras !== undefined ? { extras } : {}),
    origin: event.origin,
  };

  return ok(
    when.allDay
      ? { ...core, allDay: true, start: when.start, end: when.end }
      : { ...core, allDay: false, start: when.start, end: when.end },
  );
}

/** Deletion is unrestricted since the outbox shipped — the push handles it. */
export function assertDeletable(event: Event): Result<Event, DomainError> {
  return ok(event);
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
