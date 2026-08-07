/**
 * The ports the people use cases depend on. Declared here, implemented in
 * `infra/` (and, for the scheduling/identity/billing edges, wired in
 * `people/index.ts` from those contexts' public surfaces).
 */

import { type UserId } from "@/server/shared";
import { type EventExtras } from "@/server/scheduling/domain";

import { type ParticipantRole } from "../domain";

export interface PersonRecord {
  readonly id: string;
  readonly userId: UserId;
  readonly email: string;
  readonly displayName: string | null;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
}

export interface MeetingSnapshot {
  readonly personId: string;
  /** A reference by id, not an FK — scheduling owns the events table. */
  readonly eventId: string;
  readonly title: string;
  readonly startAt: Date;
  readonly endAt: Date;
  readonly allDay: boolean;
  readonly role: ParticipantRole;
}

export type NoteSource = "granola" | "import" | "manual";

export interface NoteRecord {
  readonly id: string;
  readonly userId: UserId;
  readonly source: NoteSource;
  readonly title: string;
  readonly body: string;
  readonly noteAt: Date;
  /** Null = review tray. */
  readonly eventId: string | null;
  readonly externalRef: string;
  readonly createdAt: Date;
}

export interface PeopleRepository {
  findPerson(userId: UserId, personId: string): Promise<PersonRecord | null>;
  findPersonByEmail(userId: UserId, email: string): Promise<PersonRecord | null>;
  /** Insert or replace by id. */
  savePerson(person: PersonRecord): Promise<void>;
  deletePerson(userId: UserId, personId: string): Promise<void>;
  /** ILIKE over name + email; null query = everyone. `lastSeenAt` desc. */
  searchPeople(userId: UserId, query: string | null): Promise<PersonRecord[]>;

  listSuppressedEmails(userId: UserId): Promise<string[]>;
  suppressEmail(userId: UserId, email: string): Promise<void>;

  /** Delete the event's rows and insert `rows` — handles removed attendees. */
  replaceEventMeetings(
    eventId: string,
    rows: readonly MeetingSnapshot[],
  ): Promise<void>;
  deleteEventMeetings(eventId: string): Promise<void>;
  /** `startAt` desc, `until` exclusive — the timeline page. */
  listMeetings(
    personId: string,
    options: { readonly until?: Date; readonly limit: number },
  ): Promise<MeetingSnapshot[]>;
  lastMeetingBefore(personId: string, at: Date): Promise<MeetingSnapshot | null>;
  nextMeetingAfter(personId: string, at: Date): Promise<MeetingSnapshot | null>;

  findNote(userId: UserId, noteId: string): Promise<NoteRecord | null>;
  findNoteByExternalRef(
    userId: UserId,
    externalRef: string,
  ): Promise<NoteRecord | null>;
  /** Insert or replace by id. */
  saveNote(note: NoteRecord): Promise<void>;
  listUnattachedNotes(userId: UserId): Promise<NoteRecord[]>;
  listNotesForPerson(personId: string): Promise<NoteRecord[]>;
  linkNotePeople(noteId: string, personIds: readonly string[]): Promise<void>;

  getProjectionCursor(): Promise<Date | null>;
  setProjectionCursor(at: Date): Promise<void>;
}

/** What the projector needs of an event — flattened, provider-free. */
export interface ProjectableEvent {
  readonly id: string;
  readonly ownerId: UserId;
  readonly title: string;
  readonly startAt: Date;
  readonly endAt: Date;
  readonly allDay: boolean;
  readonly extras?: EventExtras;
  readonly deleted: boolean;
}

export interface ProjectionPage {
  readonly events: ProjectableEvent[];
  /** The last row's `updatedAt` — the next sweep's cursor. Null when empty. */
  readonly cursor: Date | null;
}

export interface SchedulingReadPort {
  listEventsForProjectionSince(
    cursor: Date | null,
    limit: number,
  ): Promise<ProjectionPage>;
  getEventForProjection(eventId: string): Promise<ProjectableEvent | null>;
  /** Events overlapping `[at - windowMs, at + windowMs)` — attach candidates. */
  listEventsAround(
    userId: UserId,
    at: Date,
    windowMs: number,
  ): Promise<ProjectableEvent[]>;
}

export interface SelfEmailsPort {
  /** Login email + provider-account emails — never projected as people. */
  selfEmails(userId: UserId): Promise<string[]>;
}

export interface EntitlementsPort {
  contacts(userId: UserId): Promise<boolean>;
}

export interface PeoplePorts {
  readonly people: PeopleRepository;
  readonly events: SchedulingReadPort;
  readonly identity: SelfEmailsPort;
  readonly entitlements: EntitlementsPort;
  readonly newId: () => string;
  readonly now: () => Date;
}
