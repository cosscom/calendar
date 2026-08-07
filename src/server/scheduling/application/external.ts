/**
 * The surface `sync` writes Scheduling through — never the tables directly.
 * Takes plain args (not sync's types) so the dependency arrow stays
 * sync → scheduling.
 */

import {
  type CalendarId,
  type Result,
  type UserId,
  asCalendarId,
  asEventId,
  err,
  ok,
} from "@/server/shared";

import {
  type Calendar,
  type CalendarColor,
  type DomainError,
  type Event,
  type EventWhen,
  eventNotFound,
  makeEvent,
  makeMirroredCalendar,
  normalizeExtras,
} from "../domain";
import { type SchedulingPorts } from "./ports";

export async function createMirroredCalendar(
  ports: SchedulingPorts,
  input: {
    readonly ownerId: UserId;
    readonly name: string;
    readonly color: CalendarColor;
  },
): Promise<Result<Calendar, DomainError>> {
  const calendar = makeMirroredCalendar({
    id: asCalendarId(ports.newId()),
    ownerId: input.ownerId,
    name: input.name,
    color: input.color,
  });
  if (!calendar.ok) return calendar;

  await ports.calendars.save(calendar.value);
  return ok(calendar.value);
}

export async function deleteMirroredCalendar(
  ports: SchedulingPorts,
  calendarId: CalendarId,
): Promise<void> {
  await ports.calendars.delete(calendarId);
}

export interface ExternalUpsertInput {
  readonly ownerId: UserId;
  readonly calendarId: CalendarId;
  readonly provider: string;
  readonly externalId: string;
  readonly etag: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly location?: string | null;
  readonly when: EventWhen;
}

/** Upsert by `(provider, externalId)`. Matching etags are the echo-suppression no-op. */
export async function applyExternalUpsert(
  ports: SchedulingPorts,
  input: ExternalUpsertInput,
): Promise<Result<Event, DomainError>> {
  const existing = await ports.events.findByOrigin(
    input.provider,
    input.externalId,
  );

  if (existing && input.etag !== null && existing.origin.type === "synced") {
    if (existing.origin.etag === input.etag) return ok(existing);
  }

  // Merge, don't replace: locally-authored extras (attendees, reminders…)
  // survive an inbound refresh that only knows about the provider's fields.
  const extras = normalizeExtras({
    ...existing?.extras,
    ...(input.location !== undefined
      ? { location: input.location ?? undefined }
      : {}),
  });

  const event = makeEvent({
    id: existing?.id ?? asEventId(ports.newId()),
    calendarId: input.calendarId,
    ownerId: input.ownerId,
    title: input.title.trim() === "" ? "(No title)" : input.title,
    description: input.description ?? undefined,
    extras,
    when: input.when,
    origin: {
      type: "synced",
      provider: input.provider,
      externalId: input.externalId,
      etag: input.etag,
    },
  });
  if (!event.ok) return event;

  await ports.events.save(event.value);
  return ok(event.value);
}

/**
 * A push ack: stamp the provider's identity (or just its fresh etag) onto a
 * local event. The etag write is what makes the next inbound delta replaying
 * our own edit a no-op.
 */
export async function adoptExternalIdentity(
  ports: SchedulingPorts,
  eventId: string,
  origin: { provider: string; externalId: string; etag: string | null },
): Promise<Result<null, DomainError>> {
  const found = await ports.events.findAnyById(asEventId(eventId));
  if (!found || found.deleted) return err(eventNotFound(eventId));

  await ports.events.save({
    ...found.event,
    origin: { type: "synced", ...origin },
  });
  return ok(null);
}

export async function applyExternalDelete(
  ports: SchedulingPorts,
  provider: string,
  externalId: string,
): Promise<Result<null, DomainError>> {
  const existing = await ports.events.findByOrigin(provider, externalId);
  if (!existing) return err(eventNotFound(externalId));

  await ports.events.delete(existing.id);
  return ok(null);
}
