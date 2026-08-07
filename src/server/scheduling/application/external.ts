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

  const event = makeEvent({
    id: existing?.id ?? asEventId(ports.newId()),
    calendarId: input.calendarId,
    ownerId: input.ownerId,
    title: input.title.trim() === "" ? "(No title)" : input.title,
    description: input.description ?? undefined,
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
