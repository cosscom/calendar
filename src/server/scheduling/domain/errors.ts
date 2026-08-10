/**
 * Typed domain errors. Every invariant and use case reports failure as one of
 * these through `Result` — nothing in `domain/` or `application/` throws for a
 * condition the caller is meant to handle.
 *
 * Each error is a plain tagged object, not an `Error` subclass: they cross the
 * server-action boundary as data, and a class would not survive serialisation.
 */

/** `end` is not strictly after `start` (timed events). */
export interface InvalidInterval {
  readonly type: "InvalidInterval";
  readonly start: string;
  readonly end: string;
  readonly message: string;
}

/** The two instants disagree about which arm of the union they belong to. */
export interface MixedInstantKinds {
  readonly type: "MixedInstantKinds";
  readonly start: string;
  readonly end: string;
  readonly message: string;
}

/** A string that should have been an instant (or a date-only) isn't one. */
export interface MalformedInstant {
  readonly type: "MalformedInstant";
  readonly value: string;
  readonly message: string;
}

/** Title is empty or whitespace-only. */
export interface InvalidTitle {
  readonly type: "InvalidTitle";
  readonly message: string;
}

/**
 * A synced event was asked to change calendars — the one write the outbox
 * can't propagate yet (a provider-side `move` with its own semantics).
 */
export interface SyncedEventMoveUnsupported {
  readonly type: "SyncedEventMoveUnsupported";
  readonly eventId: string;
  readonly provider: string;
  readonly message: string;
}

/** The caller is not the owner of the calendar they named. */
export interface CalendarNotOwned {
  readonly type: "CalendarNotOwned";
  readonly calendarId: string;
  readonly message: string;
}

/** No calendar with that id (as far as this caller is allowed to know). */
export interface CalendarNotFound {
  readonly type: "CalendarNotFound";
  readonly calendarId: string;
  readonly message: string;
}

/** No event with that id (as far as this caller is allowed to know). */
export interface EventNotFound {
  readonly type: "EventNotFound";
  readonly eventId: string;
  readonly message: string;
}

/** A user has no native calendar and none could be resolved. */
export interface NoDefaultCalendar {
  readonly type: "NoDefaultCalendar";
  readonly message: string;
}

/** Only `native` calendars are constructible before sync ships. */
export interface UnsupportedCalendarKind {
  readonly type: "UnsupportedCalendarKind";
  readonly kind: string;
  readonly message: string;
}

/** A string that isn't an IANA time zone `Intl` recognises. */
export interface InvalidTimeZone {
  readonly type: "InvalidTimeZone";
  readonly zone: string;
  readonly message: string;
}

export type DomainError =
  | InvalidTimeZone
  | InvalidInterval
  | MixedInstantKinds
  | MalformedInstant
  | InvalidTitle
  | SyncedEventMoveUnsupported
  | CalendarNotOwned
  | CalendarNotFound
  | EventNotFound
  | NoDefaultCalendar
  | UnsupportedCalendarKind;

/* ── constructors (so call sites never hand-build the message) ── */

export const invalidInterval = (start: string, end: string): InvalidInterval => ({
  type: "InvalidInterval",
  start,
  end,
  message: `An event must end after it starts (start ${start}, end ${end}).`,
});

export const mixedInstantKinds = (
  start: string,
  end: string,
): MixedInstantKinds => ({
  type: "MixedInstantKinds",
  start,
  end,
  message: `start and end must both be date-only or both be timestamps (start ${start}, end ${end}).`,
});

export const malformedInstant = (value: string): MalformedInstant => ({
  type: "MalformedInstant",
  value,
  message: `Not a parseable instant: ${value}`,
});

export const invalidTitle = (): InvalidTitle => ({
  type: "InvalidTitle",
  message: "An event needs a title.",
});

export const syncedEventMoveUnsupported = (
  eventId: string,
  provider: string,
): SyncedEventMoveUnsupported => ({
  type: "SyncedEventMoveUnsupported",
  eventId,
  provider,
  message: `Events synced from ${provider} can't move between calendars yet.`,
});

export const calendarNotOwned = (calendarId: string): CalendarNotOwned => ({
  type: "CalendarNotOwned",
  calendarId,
  message: `Calendar ${calendarId} does not belong to this user.`,
});

export const calendarNotFound = (calendarId: string): CalendarNotFound => ({
  type: "CalendarNotFound",
  calendarId,
  message: `No calendar ${calendarId}.`,
});

export const eventNotFound = (eventId: string): EventNotFound => ({
  type: "EventNotFound",
  eventId,
  message: `No event ${eventId}.`,
});

export const noDefaultCalendar = (): NoDefaultCalendar => ({
  type: "NoDefaultCalendar",
  message: "This user has no calendar to create events in.",
});

export const invalidTimeZone = (zone: string): InvalidTimeZone => ({
  type: "InvalidTimeZone",
  zone,
  message: `"${zone}" is not a recognised time zone.`,
});

export const unsupportedCalendarKind = (
  kind: string,
): UnsupportedCalendarKind => ({
  type: "UnsupportedCalendarKind",
  kind,
  message: `Calendars of kind "${kind}" cannot be created directly.`,
});
