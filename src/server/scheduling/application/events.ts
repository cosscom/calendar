/**
 * Event use cases.
 *
 * Ownership is enforced twice on purpose: the repository query is scoped to
 * the caller *and* the entity is re-checked with `assertOwnsEvent`. The first
 * is the fast path, the second is the one that still holds if a query is ever
 * written wrong.
 */

import {
  type CalendarId,
  type EventId,
  type Interval,
  type Result,
  type UserId,
  asEventId,
  err,
  ok,
} from "@/server/shared";

import {
  type CalendarColor,
  type DomainError,
  type Event,
  type EventPatch,
  type EventWhen,
  applyPatch,
  assertDeletable,
  assertOwnsEvent,
  eventNotFound,
  invalidInterval,
  makeEvent,
} from "../domain";
import { loadOwnedCalendar } from "./calendars";
import { type ListEventsOptions, type SchedulingPorts } from "./ports";
import { resolveDefaultCalendar } from "./preferences";

export interface CreateEventInput {
  readonly title: string;
  readonly when: EventWhen;
  readonly description?: string;
  readonly color?: CalendarColor;
  /** Omitted → the user's default calendar, then their native one. */
  readonly calendarId?: CalendarId;
}

export async function createEvent(
  ports: SchedulingPorts,
  callerId: UserId,
  input: CreateEventInput,
): Promise<Result<Event, DomainError>> {
  const calendarId = input.calendarId
    ? await loadOwnedCalendar(ports, callerId, input.calendarId).then((r) =>
        r.ok ? ok(r.value.id) : r,
      )
    : await resolveDefaultCalendar(ports, callerId);
  if (!calendarId.ok) return calendarId;

  const event = makeEvent({
    id: asEventId(ports.newId()),
    calendarId: calendarId.value,
    ownerId: callerId,
    title: input.title,
    description: input.description,
    color: input.color,
    when: input.when,
    // Origin is not an input: only `sync` creates synced events, and it does
    // so through its own application service, never this use case.
  });
  if (!event.ok) return event;

  await ports.events.save(event.value);
  return ok(event.value);
}

export async function updateEvent(
  ports: SchedulingPorts,
  callerId: UserId,
  eventId: EventId,
  patch: EventPatch,
): Promise<Result<Event, DomainError>> {
  const existing = await loadOwnedEvent(ports, callerId, eventId);
  if (!existing.ok) return existing;

  // Moving an event between calendars is a create-shaped act: the target has
  // to be the caller's too, or ownership would leak one event at a time.
  if (patch.calendarId && patch.calendarId !== existing.value.calendarId) {
    const target = await loadOwnedCalendar(ports, callerId, patch.calendarId);
    if (!target.ok) return target;
  }

  const patched = applyPatch(existing.value, patch);
  if (!patched.ok) return patched;

  await ports.events.save(patched.value);
  return ok(patched.value);
}

export async function deleteEvent(
  ports: SchedulingPorts,
  callerId: UserId,
  eventId: EventId,
): Promise<Result<EventId, DomainError>> {
  const existing = await loadOwnedEvent(ports, callerId, eventId);
  if (!existing.ok) return existing;

  const deletable = assertDeletable(existing.value);
  if (!deletable.ok) return deletable;

  // Hard delete for now. Milestone 4 tombstones instead (`deleted_at` is
  // already on the table) so a failed outbound push cannot resurrect a row.
  await ports.events.delete(eventId);
  return ok(eventId);
}

export interface ListEventsInput extends ListEventsOptions {
  readonly range: Interval;
}

/**
 * Every event of the caller's that overlaps the range. This is the read the
 * component's persistence adapter makes for a visible week/month.
 */
export async function listEventsInRange(
  ports: SchedulingPorts,
  callerId: UserId,
  input: ListEventsInput,
): Promise<Result<Event[], DomainError>> {
  if (input.range.end.getTime() <= input.range.start.getTime()) {
    return err(
      invalidInterval(
        input.range.start.toISOString(),
        input.range.end.toISOString(),
      ),
    );
  }

  // A caller may only narrow to calendars they own; naming someone else's is
  // an error, not a silently empty result.
  if (input.calendarIds) {
    for (const id of input.calendarIds) {
      const owned = await loadOwnedCalendar(ports, callerId, id);
      if (!owned.ok) return owned;
    }
  }

  const events = await ports.events.listInRange(callerId, input.range, {
    calendarIds: input.calendarIds,
  });
  return ok(events.filter((e) => e.ownerId === callerId));
}

export async function getEvent(
  ports: SchedulingPorts,
  callerId: UserId,
  eventId: EventId,
): Promise<Result<Event, DomainError>> {
  return loadOwnedEvent(ports, callerId, eventId);
}

async function loadOwnedEvent(
  ports: SchedulingPorts,
  callerId: UserId,
  eventId: EventId,
): Promise<Result<Event, DomainError>> {
  const event = await ports.events.findById(eventId);
  if (!event) return err(eventNotFound(eventId));
  return assertOwnsEvent(event, callerId);
}
