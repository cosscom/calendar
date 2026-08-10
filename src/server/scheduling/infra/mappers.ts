/**
 * Row ↔ domain mapping. The only place in the app where a database shape and
 * a domain shape are both in scope.
 *
 * Everything above this file speaks `Calendar` / `Event` / `UserPreferences`;
 * everything below speaks columns.
 */

import {
  type Instant,
  asCalendarId,
  asEventId,
  asUserId,
  toDateOnly,
} from "@/server/shared";

import {
  DEFAULT_CALENDAR_COLOR,
  type Calendar,
  type CalendarColor,
  type CalendarKind,
  type Event,
  type EventExtras,
  type EventOrigin,
  type UserPreferences,
  isCalendarColor,
  isWeekStartDay,
  normalizeExtras,
} from "../domain";
import {
  type CalendarRow,
  type EventRow,
  type UserPreferencesRow,
  calendars,
  events,
  userPreferences,
} from "./schema";

/* ───────────────────────────── instants ───────────────────────────── */

const OFFSET = /(Z|[+-]\d{2}:\d{2})$/;

/** The offset an authored instant carried, or `"Z"`. See `schema.ts`. */
export const offsetOf = (instant: Instant): string =>
  OFFSET.exec(instant)?.[1] ?? "Z";

/**
 * Render a stored instant back in the offset it was authored with, so the
 * string the component receives is the string it sent.
 */
export function withOffset(at: Date, offset: string | null): Instant {
  if (!offset || offset === "Z") return at.toISOString().replace(/\.\d{3}Z$/, "Z");

  const sign = offset.startsWith("-") ? -1 : 1;
  const [hours, minutes] = offset.slice(1).split(":").map(Number);
  const shiftMinutes = sign * (hours * 60 + (minutes ?? 0));
  const shifted = new Date(at.getTime() + shiftMinutes * 60_000);
  return `${shifted.toISOString().slice(0, 19)}${offset}`;
}

/* ───────────────────────────── calendars ──────────────────────────── */

const toColor = (value: string | null): CalendarColor | undefined =>
  value && isCalendarColor(value) ? value : undefined;

export function toCalendar(row: CalendarRow): Calendar {
  return {
    id: asCalendarId(row.id),
    ownerId: asUserId(row.ownerId),
    name: row.name,
    // A colour that is not a palette key can only come from a hand-edited row
    // or a future migration; falling back beats throwing on a read path.
    color: toColor(row.color) ?? DEFAULT_CALENDAR_COLOR,
    kind: row.kind as CalendarKind,
    isPrimary: row.isPrimary,
  };
}

export function toCalendarRow(
  calendar: Calendar,
): typeof calendars.$inferInsert {
  return {
    id: calendar.id,
    ownerId: calendar.ownerId,
    name: calendar.name,
    color: calendar.color,
    kind: calendar.kind,
    isPrimary: calendar.isPrimary,
  };
}

/* ─────────────────────────────── events ───────────────────────────── */

function toOrigin(row: EventRow): EventOrigin {
  if (!row.provider || !row.externalId) return { type: "local" };
  return {
    type: "synced",
    provider: row.provider,
    externalId: row.externalId,
    etag: row.etag,
  };
}

export function toEvent(row: EventRow): Event {
  const color = toColor(row.color);
  const extras = normalizeExtras((row.extras as EventExtras | null) ?? undefined);
  const core = {
    id: asEventId(row.id),
    calendarId: asCalendarId(row.calendarId),
    ownerId: asUserId(row.ownerId),
    title: row.title,
    ...(row.description ? { description: row.description } : {}),
    ...(color ? { color } : {}),
    ...(extras ? { extras } : {}),
    origin: toOrigin(row),
  };

  // All-day rows are stored at UTC midnight, so the date-only strings come
  // straight back out. See the storage note in `schema.ts`.
  return row.allDay
    ? {
        ...core,
        allDay: true,
        start: toDateOnly(row.startAt),
        end: toDateOnly(row.endAt),
      }
    : {
        ...core,
        allDay: false,
        start: withOffset(row.startAt, row.startOffset),
        end: withOffset(row.endAt, row.endOffset),
      };
}

export function toEventRow(event: Event): typeof events.$inferInsert {
  const synced = event.origin.type === "synced" ? event.origin : null;

  return {
    id: event.id,
    calendarId: event.calendarId,
    ownerId: event.ownerId,
    title: event.title,
    description: event.description ?? null,
    color: event.color ?? null,
    extras: event.extras ?? null,
    allDay: event.allDay,
    startAt: new Date(
      event.allDay ? `${event.start}T00:00:00Z` : event.start,
    ),
    endAt: new Date(event.allDay ? `${event.end}T00:00:00Z` : event.end),
    startOffset: event.allDay ? null : offsetOf(event.start),
    endOffset: event.allDay ? null : offsetOf(event.end),
    provider: synced?.provider ?? null,
    externalId: synced?.externalId ?? null,
    etag: synced?.etag ?? null,
    deletedAt: null,
  };
}

/* ──────────────────────────── preferences ─────────────────────────── */

export function toPreferences(row: UserPreferencesRow): UserPreferences {
  return {
    userId: asUserId(row.userId),
    defaultCalendarId: row.defaultCalendarId
      ? asCalendarId(row.defaultCalendarId)
      : null,
    onboardedAt: row.onboardedAt,
    displayTimeZone: row.displayTimeZone,
    secondaryTimeZones: row.secondaryTimeZones ?? [],
    // stored ints predating the check constraint could hold anything; an
    // unknown day reads as "default" rather than crashing the mapper
    weekStartsOn:
      row.weekStartsOn !== null && isWeekStartDay(row.weekStartsOn)
        ? row.weekStartsOn
        : null,
    showWeekends: row.showWeekends,
    showDeclinedEvents: row.showDeclinedEvents,
    keymap: row.keymap ?? {},
  };
}

export function toPreferencesRow(
  preferences: UserPreferences,
): typeof userPreferences.$inferInsert {
  return {
    userId: preferences.userId,
    defaultCalendarId: preferences.defaultCalendarId,
    onboardedAt: preferences.onboardedAt,
    displayTimeZone: preferences.displayTimeZone,
    secondaryTimeZones: [...preferences.secondaryTimeZones],
    weekStartsOn: preferences.weekStartsOn,
    showWeekends: preferences.showWeekends,
    showDeclinedEvents: preferences.showDeclinedEvents,
    keymap: { ...preferences.keymap },
  };
}
