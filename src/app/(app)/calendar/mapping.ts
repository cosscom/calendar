import "server-only";

/**
 * The component ↔ scheduling translation, in one file.
 *
 * There is very little to translate, and that is by design: `CalEvent` and the
 * domain's `Event` were built to the same `when` convention (offset-qualified
 * instants, or date-only strings with an EXCLUSIVE end), so this is a field
 * rename and a couple of nullability decisions rather than an anti-corruption
 * layer. If this file ever grows a special case, the two models have drifted
 * and that is the bug to fix.
 *
 * The app layer is allowed to know both shapes — that is what an interface
 * layer is for. What it is NOT allowed to do is make decisions: no invariant
 * is checked here, because the domain checks them all and would then be
 * checking them twice, differently.
 */

import type { CalEvent } from "kloq";

import {
  isCalendarColor,
  isSyncedOrigin,
  type CalendarColor,
  type Event,
  type EventWhen,
} from "@/server/scheduling";
import type { EventExtras } from "@/server/scheduling";

import type { EventExtrasDTO, EventWhenDTO } from "./types";

/**
 * A stored event, as the component wants it.
 *
 * `color` is optional on both sides and means the same thing on both: absent
 * is "inherit the calendar's colour". So it passes straight through — a
 * substituted default here would be a colour the user never picked, and
 * `resolveEventColor` would then honour it over the calendar's, which is
 * exactly the pick-a-colour bug this mapping must not reintroduce.
 */
export function toCalEvent(event: Event): CalEvent {
  const core = {
    id: event.id as string,
    title: event.title,
    description: event.description,
    color: event.color,
    calendarId: event.calendarId as string,
    // The extras bag was authored by the component, so its fields already
    // ARE `CalEvent`'s optionals (attendee status, reminder method, …).
    ...((event.extras ?? {}) as Partial<CalEvent>),
    // Feed events have nowhere to push an edit — the UI should say so
    // rather than let the next sync quietly revert it.
    ...(isSyncedOrigin(event.origin) && event.origin.provider === "ics"
      ? { readOnly: true }
      : {}),
  };

  return event.allDay
    ? { ...core, allDay: true, start: event.start, end: event.end }
    : { ...core, allDay: false, start: event.start, end: event.end };
}

/** DTO → domain: the same fields under the same names; a copy, not a translation. */
export function toEventExtras(
  dto: EventExtrasDTO | undefined | null,
): EventExtras | undefined {
  if (!dto) return undefined;
  return dto as EventExtras;
}

/**
 * The wire `when` as the domain's `EventWhen`.
 *
 * A cast in name only — both sides are the same two strings under the same
 * convention — and deliberately unvalidated: `validateWhen` in the domain is
 * the single place that decides whether a pair of instants is legal, and it
 * runs on everything that reaches it. A parallel check here could only ever
 * disagree with it.
 */
export function toEventWhen(when: EventWhenDTO): EventWhen {
  return when.allDay
    ? { allDay: true, start: when.start, end: when.end }
    : { allDay: false, start: when.start, end: when.end };
}

/**
 * A palette key the domain will accept, or `undefined`.
 *
 * The component and the domain publish the same five keys, so in practice this
 * never rejects anything. It exists because the value arrives over the wire
 * from a browser, and "the client and the server happen to agree today" is not
 * a validation strategy.
 */
export function toCalendarColor(
  value: string | null | undefined,
): CalendarColor | undefined {
  if (typeof value !== "string") return undefined;
  return isCalendarColor(value) ? value : undefined;
}
