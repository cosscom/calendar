/**
 * Attendees → people. Idempotent by construction: upserts keyed on
 * `(userId, email)` and a replace of the event's meeting rows, so
 * re-projecting an unchanged event is a no-op.
 */

import { extractParticipants, withoutEmails, bestName } from "../domain";
import {
  type MeetingSnapshot,
  type PeoplePorts,
  type PersonRecord,
  type ProjectableEvent,
} from "./ports";

export async function projectEvent(
  ports: PeoplePorts,
  event: ProjectableEvent,
): Promise<void> {
  if (event.deleted) {
    await ports.people.deleteEventMeetings(event.id);
    return;
  }

  const excluded = [
    ...(await ports.identity.selfEmails(event.ownerId)),
    ...(await ports.people.listSuppressedEmails(event.ownerId)),
  ];
  const participants = withoutEmails(
    extractParticipants(event.extras),
    excluded,
  );

  // Solo blocks create no people — and an event whose attendees were all
  // removed must lose its rows.
  if (participants.length === 0) {
    await ports.people.deleteEventMeetings(event.id);
    return;
  }

  const rows: MeetingSnapshot[] = [];
  for (const participant of participants) {
    const existing = await ports.people.findPersonByEmail(
      event.ownerId,
      participant.email,
    );
    const person: PersonRecord = existing
      ? {
          ...existing,
          displayName:
            bestName(existing.displayName, participant.name) ?? null,
          firstSeenAt:
            event.startAt < existing.firstSeenAt
              ? event.startAt
              : existing.firstSeenAt,
          lastSeenAt:
            event.startAt > existing.lastSeenAt
              ? event.startAt
              : existing.lastSeenAt,
        }
      : {
          id: ports.newId(),
          userId: event.ownerId,
          email: participant.email,
          displayName: participant.name ?? null,
          firstSeenAt: event.startAt,
          lastSeenAt: event.startAt,
        };
    await ports.people.savePerson(person);

    rows.push({
      personId: person.id,
      eventId: event.id,
      title: event.title,
      startAt: event.startAt,
      endAt: event.endAt,
      allDay: event.allDay,
      role: participant.role,
    });
  }

  await ports.people.replaceEventMeetings(event.id, rows);
}

/**
 * Page through events updated since the stored cursor and re-project. Heals
 * missed writes; with the cursor at null it is the launch backfill.
 */
export async function runProjectionSweep(
  ports: PeoplePorts,
  batchSize = 200,
): Promise<{ projected: number }> {
  let projected = 0;
  for (;;) {
    const cursor = await ports.people.getProjectionCursor();
    const page = await ports.events.listEventsForProjectionSince(
      cursor,
      batchSize,
    );
    if (page.events.length === 0) return { projected };

    for (const event of page.events) await projectEvent(ports, event);
    if (page.cursor) await ports.people.setProjectionCursor(page.cursor);

    projected += page.events.length;
    if (page.events.length < batchSize || !page.cursor) return { projected };
  }
}
