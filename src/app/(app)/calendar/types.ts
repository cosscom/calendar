/**
 * The wire vocabulary between the calendar client island and its server
 * actions.
 *
 * It lives in its own module because both halves need it and neither may
 * import the other's: `actions.ts` is a `"use server"` file (nothing but async
 * functions may cross out of it) and `mapping.ts` is `server-only` (the client
 * bundle may not touch it). Nothing here imports either side — the types are
 * pure shape.
 *
 * Everything is plain JSON. A server action's argument and return value are
 * serialised, so a `Date`, a branded id or a domain `Result` cannot appear
 * here; the branding is re-applied on the server side of the boundary, which
 * is also the only place that can check it means anything.
 */

import type { CalEvent } from "kloq";

/**
 * What every action returns.
 *
 * Deliberately NOT the domain's `Result`: the app layer must not leak
 * `DomainError`'s full union into the client bundle, and `{ ok, data }` is the
 * shape the component's optimistic seam already reasons about. `error.message`
 * is user-presentable (the domain guarantees it); `error.type` is the tag a
 * caller can branch on without parsing prose.
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { type: string; message: string } };

/**
 * The "when" half of an event, in exactly the component's convention:
 * offset-qualified instants when timed, date-only strings with an EXCLUSIVE
 * end when all-day. It is byte-identical to the scheduling context's
 * `EventWhen`, which is the whole point — this boundary is a copy, not a
 * translation.
 */
export type EventWhenDTO =
  | { allDay: false; start: string; end: string }
  | { allDay: true; start: string; end: string };

/**
 * The optional event-model fields (location, attendees, recurrence, …),
 * mirroring the component's `CalEvent` optionals and the domain's
 * `EventExtras`. Sent as one bag, replaced as a unit — the client merges.
 */
export interface EventExtrasDTO {
  location?: string;
  meetingUrl?: string;
  organizer?: string;
  attendees?: CalEvent["attendees"];
  reminders?: CalEvent["reminders"];
  busy?: boolean;
  rrule?: string;
  exdates?: string[];
  recurrenceId?: string;
  timeZone?: string;
}

export interface CreateEventPayload {
  title: string;
  when: EventWhenDTO;
  description?: string;
  color?: CalEvent["color"];
  extras?: EventExtrasDTO;
  /** Omitted means "the user's default calendar" — the server decides. */
  calendarId?: string;
}

/**
 * A partial edit. `null` clears a nullable field; an absent key leaves it
 * alone. `when` moves as a unit, mirroring the domain's `EventPatch` — the
 * client folds the component's looser `CalEventPatch` into this shape.
 */
export interface UpdateEventPayload {
  title?: string;
  description?: string | null;
  color?: CalEvent["color"] | null;
  /** The merged bag whenever any extra changed; `null` clears them all. */
  extras?: EventExtrasDTO | null;
  calendarId?: string;
  when?: EventWhenDTO;
}
