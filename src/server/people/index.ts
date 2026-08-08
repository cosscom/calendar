/**
 * Public surface of the People context. `import { people } from
 * "@/server/people"` is the only entry point the app layer may use.
 *
 * Everything here is derived (from scheduling's events) or imported (notes);
 * the projection reads events through a narrow port over scheduling's
 * application surface, never its tables.
 */

import "server-only";

import { apps } from "@/server/apps";
import { getEntitlements } from "@/server/billing";
import { listUserEmails } from "@/server/identity";
import { type Event, scheduling } from "@/server/scheduling";
import { type UserId, asEventId, newId, parseInstant } from "@/server/shared";

import {
  type EntitlementsPort,
  type NoteFileInput,
  type PeoplePorts,
  type ProjectableEvent,
  type SchedulingReadPort,
  attachNote,
  importNotes,
  listPeople,
  listUnattachedNotes,
  personPeek,
  personTimeline,
  projectEvent,
  removePerson,
  runProjectionSweep,
  syncContacts,
} from "./application";
import { GoogleContactsAdapter } from "./infra/google-contacts";
import { DrizzlePeopleRepository } from "./infra/repositories";

export type { PeopleError, Participant, ParticipantRole } from "./domain";
export type {
  ImportReport,
  MeetingSnapshot,
  NoteFileInput,
  NoteRecord,
  PeoplePorts,
  ContactsSyncSummary,
  EnrichedPerson,
  PersonPeek,
  PersonRecord,
  PersonTimeline,
  ProjectableEvent,
} from "./application";

function toProjectable(entry: { event: Event; deleted: boolean }): ProjectableEvent {
  const { event } = entry;
  return {
    id: event.id,
    ownerId: event.ownerId,
    title: event.title,
    startAt: parseInstant(event.start),
    endAt: parseInstant(event.end),
    allDay: event.allDay,
    extras: event.extras,
    deleted: entry.deleted,
  };
}

const schedulingRead: SchedulingReadPort = {
  async listEventsForProjectionSince(cursor, limit) {
    const rows = await scheduling.ports.events.listUpdatedSince(cursor, limit);
    return {
      events: rows.map(toProjectable),
      cursor: rows.length > 0 ? rows[rows.length - 1].updatedAt : null,
    };
  },
  async getEventForProjection(eventId) {
    const found = await scheduling.ports.events.findAnyById(asEventId(eventId));
    return found ? toProjectable(found) : null;
  },
  async listEventsAround(userId, at, windowMs) {
    const events = await scheduling.ports.events.listInRange(userId, {
      start: new Date(at.getTime() - windowMs),
      end: new Date(at.getTime() + windowMs),
    });
    return events.map((event) => toProjectable({ event, deleted: false }));
  },
};

const entitlements: EntitlementsPort = {
  async contacts(userId) {
    if (process.env.PEOPLE_BETA === "1") return true;
    return (await getEntitlements(userId)).contacts;
  },
};

export function makePeopleService(ports: PeoplePorts) {
  return {
    listPeople: (callerId: UserId, query?: string) =>
      listPeople(ports, callerId, query),
    personPeek: (callerId: UserId, personId: string) =>
      personPeek(ports, callerId, personId),
    personTimeline: (
      callerId: UserId,
      personId: string,
      options?: { until?: Date; limit?: number },
    ) => personTimeline(ports, callerId, personId, options),
    removePerson: (callerId: UserId, personId: string) =>
      removePerson(ports, callerId, personId),

    listUnattachedNotes: (callerId: UserId) =>
      listUnattachedNotes(ports, callerId),
    attachNote: (callerId: UserId, noteId: string, eventId: string) =>
      attachNote(ports, callerId, noteId, eventId),
    importNotes: (callerId: UserId, files: readonly NoteFileInput[]) =>
      importNotes(ports, callerId, files),

    projectEvent: (event: ProjectableEvent) => projectEvent(ports, event),
    runProjectionSweep: () => runProjectionSweep(ports),
    syncContacts: (installId: string) => syncContacts(ports, installId),

    ports,
  };
}

export type PeopleService = ReturnType<typeof makePeopleService>;

export const people: PeopleService = makePeopleService({
  people: new DrizzlePeopleRepository(),
  events: schedulingRead,
  identity: { selfEmails: (userId) => listUserEmails(userId) },
  entitlements,
  contactsProviders: [new GoogleContactsAdapter()],
  installs: apps.installs,
  access: apps.access,
  newId,
  now: () => new Date(),
});
