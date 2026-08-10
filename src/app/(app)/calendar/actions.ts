"use server";

/**
 * The persistence seam, as server actions.
 *
 * These are **translators, not logic**. Each one does exactly four things, in
 * the same order, and nothing else:
 *
 *   1. resolve the caller from the session (an action is a public POST
 *      endpoint — render-time gating is not a security boundary),
 *   2. map the wire shape onto the scheduling context's vocabulary,
 *   3. call one use case,
 *   4. map the `Result` onto a serialisable `ActionResult`.
 *
 * No invariant is enforced here, no ownership is checked here, no id is
 * minted here. Every one of those belongs to `@/server/scheduling`, which
 * takes the caller's id as its first argument precisely so this layer cannot
 * forget to say who is asking. The dependency rule is the point:
 * `app/ → application only`.
 *
 * Failures come back as data rather than as thrown errors. That is not
 * politeness — the client turns a failed action into a rejected `onCommit`,
 * and the component reverts the optimistic change off that rejection. A thrown
 * error would reach the browser as an opaque digest with no message to show.
 */

import { currentUser } from "@/server/identity";
import { scheduling, type DomainError } from "@/server/scheduling";
import { asCalendarId, asEventId, asUserId, type UserId } from "@/server/shared";
import { sync } from "@/server/sync";

import { toCalEvent, toCalendarColor, toEventExtras, toEventWhen } from "./mapping";
import type {
  ActionResult,
  CreateEventPayload,
  UpdateEventPayload,
} from "./types";
import type { CalEvent } from "kloq";

/* ── the two lines every action starts and ends with ───────────────── */

/**
 * `currentUser` rather than `requireUser`: an action must answer "you are
 * signed out" as a value the form can render, and `requireUser` throws. The
 * guard is no weaker — nothing below runs without an id — it just reports
 * differently.
 */
async function callerId(): Promise<UserId | null> {
  const user = await currentUser();
  return user ? asUserId(user.id) : null;
}

const unauthenticated = <T,>(): ActionResult<T> => ({
  ok: false,
  error: { type: "Unauthenticated", message: "Please sign in again." },
});

/** A `DomainError` is already a tagged, user-presentable object; keep both halves. */
const failure = <T,>(error: DomainError): ActionResult<T> => ({
  ok: false,
  error: { type: error.type, message: error.message },
});

/* ── events ────────────────────────────────────────────────────────── */

export async function createEventAction(
  input: CreateEventPayload,
): Promise<ActionResult<CalEvent>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await scheduling.createEvent(caller, {
    title: input.title,
    when: toEventWhen(input.when),
    description: input.description,
    color: toCalendarColor(input.color),
    extras: toEventExtras(input.extras),
    // Absent is meaningful: the use case falls back to the user's default
    // calendar, which is the only place that decision belongs.
    calendarId: input.calendarId ? asCalendarId(input.calendarId) : undefined,
  });

  if (result.ok) await sync.requestSync(caller);
  return result.ok
    ? { ok: true, data: toCalEvent(result.value) }
    : failure(result.error);
}

export async function updateEventAction(
  eventId: string,
  patch: UpdateEventPayload,
): Promise<ActionResult<CalEvent>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await scheduling.updateEvent(caller, asEventId(eventId), {
    ...("title" in patch ? { title: patch.title } : {}),
    ...("description" in patch
      ? { description: patch.description ?? null }
      : {}),
    // `null` clears the colour back to inheriting the calendar's; an
    // unrecognised key is dropped rather than clearing, since "the client sent
    // a colour we don't know" must not silently erase the one that was there.
    ...("color" in patch
      ? { color: patch.color === null ? null : toCalendarColor(patch.color) }
      : {}),
    ...("extras" in patch
      ? { extras: patch.extras === null ? null : toEventExtras(patch.extras) }
      : {}),
    ...(patch.calendarId
      ? { calendarId: asCalendarId(patch.calendarId) }
      : {}),
    ...(patch.when ? { when: toEventWhen(patch.when) } : {}),
  });

  if (result.ok) await sync.requestSync(caller);
  return result.ok
    ? { ok: true, data: toCalEvent(result.value) }
    : failure(result.error);
}

export async function deleteEventAction(
  eventId: string,
): Promise<ActionResult<string>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await scheduling.deleteEvent(caller, asEventId(eventId));
  if (result.ok) await sync.requestSync(caller);
  return result.ok ? { ok: true, data: result.value } : failure(result.error);
}

/**
 * Every event overlapping `[start, end)`.
 *
 * The client calls this when the user navigates outside the window the page
 * was rendered with. Overlap, not containment — an event that starts before
 * the range and ends inside it is visible in that range, and the repository
 * already answers it that way.
 */
export async function listEventsAction(
  startISO: string,
  endISO: string,
): Promise<ActionResult<CalEvent[]>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const start = new Date(startISO);
  const end = new Date(endISO);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      ok: false,
      error: { type: "MalformedInstant", message: "That range isn't a date." },
    };
  }

  const result = await scheduling.listEventsInRange(caller, {
    range: { start, end },
  });

  return result.ok
    ? { ok: true, data: result.value.map(toCalEvent) }
    : failure(result.error);
}

/* ── preferences ───────────────────────────────────────────────────── */

/**
 * The calendar's time-zone preferences: the zone the grid is drawn in
 * (`null` = the device's own) and the extra zones beside the hour axis.
 * Validation lives in the use case — an unknown zone rejects whole.
 */
export async function setTimeZonesAction(
  displayTimeZone: string | null,
  secondaryTimeZones: string[],
): Promise<ActionResult<null>> {
  const caller = await callerId();
  if (!caller) return unauthenticated();

  const result = await scheduling.setTimeZones(
    caller,
    displayTimeZone,
    secondaryTimeZones,
  );
  return result.ok ? { ok: true, data: null } : failure(result.error);
}
