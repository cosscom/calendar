/**
 * Read surface + the review tray. `personPeek` is free; the full timeline,
 * the tray and attaching are gated on the contacts entitlement (the port
 * resolves `true` for everyone while PEOPLE_BETA is on — see `people/index.ts`).
 */

import { type Result, type UserId, err, ok } from "@/server/shared";

import {
  type PeopleError,
  eventNotFound,
  extractParticipants,
  noteNotFound,
  notEntitled,
  personNotFound,
  withoutEmails,
} from "../domain";
import {
  type MeetingSnapshot,
  type NoteRecord,
  type PeoplePorts,
  type PersonRecord,
} from "./ports";
import { projectEvent } from "./projection";

/** A person plus the contact-profile enrichment (name fill + photo). */
export type EnrichedPerson = PersonRecord & { readonly photoUrl: string | null };

async function enrich(
  ports: PeoplePorts,
  userId: UserId,
  records: PersonRecord[],
): Promise<EnrichedPerson[]> {
  if (records.length === 0) return [];
  const profiles = await ports.people.mapContactProfiles(
    userId,
    records.map((p) => p.email),
  );
  return records.map((person) => {
    const profile = profiles.get(person.email);
    return {
      ...person,
      displayName: person.displayName ?? profile?.displayName ?? null,
      photoUrl: profile?.photoUrl ?? null,
    };
  });
}

async function requireContacts(
  ports: PeoplePorts,
  userId: UserId,
): Promise<Result<null, PeopleError>> {
  return (await ports.entitlements.contacts(userId))
    ? ok(null)
    : err(notEntitled());
}

export async function listPeople(
  ports: PeoplePorts,
  callerId: UserId,
  query?: string,
): Promise<EnrichedPerson[]> {
  const trimmed = query?.trim();
  const records = await ports.people.searchPeople(
    callerId,
    trimmed ? trimmed : null,
  );
  return enrich(ports, callerId, records);
}

export interface PersonPeek {
  readonly person: EnrichedPerson;
  readonly lastMeeting: MeetingSnapshot | null;
  readonly nextMeeting: MeetingSnapshot | null;
}

export async function personPeek(
  ports: PeoplePorts,
  callerId: UserId,
  personId: string,
): Promise<Result<PersonPeek, PeopleError>> {
  const person = await ports.people.findPerson(callerId, personId);
  if (!person) return err(personNotFound(personId));

  const now = ports.now();
  const [enriched] = await enrich(ports, callerId, [person]);
  return ok({
    person: enriched,
    lastMeeting: await ports.people.lastMeetingBefore(personId, now),
    nextMeeting: await ports.people.nextMeetingAfter(personId, now),
  });
}

export interface PersonTimeline {
  readonly person: EnrichedPerson;
  readonly meetings: MeetingSnapshot[];
  readonly notes: NoteRecord[];
}

export async function personTimeline(
  ports: PeoplePorts,
  callerId: UserId,
  personId: string,
  options?: { readonly until?: Date; readonly limit?: number },
): Promise<Result<PersonTimeline, PeopleError>> {
  const gate = await requireContacts(ports, callerId);
  if (!gate.ok) return gate;

  const person = await ports.people.findPerson(callerId, personId);
  if (!person) return err(personNotFound(personId));

  const meetings = await ports.people.listMeetings(personId, {
    until: options?.until,
    limit: options?.limit ?? 50,
  });
  const notes = await ports.people.listNotesForPerson(personId);
  const [enriched] = await enrich(ports, callerId, [person]);
  return ok({ person: enriched, meetings, notes });
}

export async function listUnattachedNotes(
  ports: PeoplePorts,
  callerId: UserId,
): Promise<Result<NoteRecord[], PeopleError>> {
  const gate = await requireContacts(ports, callerId);
  if (!gate.ok) return gate;
  return ok(await ports.people.listUnattachedNotes(callerId));
}

/**
 * Manual attach from the review tray. Projects the event first so its people
 * exist, then links them to the note.
 */
export async function attachNote(
  ports: PeoplePorts,
  callerId: UserId,
  noteId: string,
  eventId: string,
): Promise<Result<NoteRecord, PeopleError>> {
  const gate = await requireContacts(ports, callerId);
  if (!gate.ok) return gate;

  const note = await ports.people.findNote(callerId, noteId);
  if (!note) return err(noteNotFound(noteId));

  const event = await ports.events.getEventForProjection(eventId);
  if (!event || event.deleted || event.ownerId !== callerId) {
    return err(eventNotFound(eventId));
  }

  await projectEvent(ports, event);
  await linkEventPeople(ports, callerId, noteId, event.extras);

  const attached: NoteRecord = { ...note, eventId };
  await ports.people.saveNote(attached);
  return ok(attached);
}

export async function linkEventPeople(
  ports: PeoplePorts,
  userId: UserId,
  noteId: string,
  extras: Parameters<typeof extractParticipants>[0],
): Promise<void> {
  const excluded = [
    ...(await ports.identity.selfEmails(userId)),
    ...(await ports.people.listSuppressedEmails(userId)),
  ];
  const participants = withoutEmails(extractParticipants(extras), excluded);

  const personIds: string[] = [];
  for (const participant of participants) {
    const person = await ports.people.findPersonByEmail(
      userId,
      participant.email,
    );
    if (person) personIds.push(person.id);
  }
  if (personIds.length > 0) {
    await ports.people.linkNotePeople(noteId, personIds);
  }
}

/**
 * "Not actually a contact": delete the person AND suppress the email, so the
 * projector cannot resurrect them.
 */
export async function removePerson(
  ports: PeoplePorts,
  callerId: UserId,
  personId: string,
): Promise<Result<null, PeopleError>> {
  const person = await ports.people.findPerson(callerId, personId);
  if (!person) return err(personNotFound(personId));

  await ports.people.suppressEmail(callerId, person.email);
  await ports.people.deletePerson(callerId, personId);
  return ok(null);
}
