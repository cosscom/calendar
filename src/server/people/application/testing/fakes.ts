/**
 * In-memory ports for the people use-case tests. Test-only by placement:
 * nothing under `testing/` is exported from the context's public surface.
 */

import { type UserId } from "@/server/shared";

import type { AppInstall } from "@/server/apps/domain";

import {
  type ContactProfile,
  type ContactsProviderPort,
  type InstallsPort,
  type MeetingSnapshot,
  type NoteRecord,
  type PeoplePorts,
  type PeopleRepository,
  type PersonRecord,
  type ProjectableEvent,
  type ProjectionPage,
  type SchedulingReadPort,
} from "../ports";

export class FakePeopleRepository implements PeopleRepository {
  readonly persons = new Map<string, PersonRecord>();
  readonly meetings = new Map<string, MeetingSnapshot>();
  readonly notes = new Map<string, NoteRecord>();
  readonly notePeople = new Set<string>();
  readonly suppressed = new Set<string>();
  private cursor: Date | null = null;

  async findPerson(userId: UserId, personId: string): Promise<PersonRecord | null> {
    const person = this.persons.get(personId);
    return person && person.userId === userId ? person : null;
  }

  async findPersonByEmail(userId: UserId, email: string): Promise<PersonRecord | null> {
    return (
      [...this.persons.values()].find(
        (p) => p.userId === userId && p.email === email,
      ) ?? null
    );
  }

  async savePerson(person: PersonRecord): Promise<void> {
    this.persons.set(person.id, person);
  }

  async deletePerson(userId: UserId, personId: string): Promise<void> {
    const person = await this.findPerson(userId, personId);
    if (!person) return;
    this.persons.delete(personId);
    for (const [key, m] of this.meetings) {
      if (m.personId === personId) this.meetings.delete(key);
    }
    for (const link of this.notePeople) {
      if (link.endsWith(`:${personId}`)) this.notePeople.delete(link);
    }
  }

  async searchPeople(userId: UserId, query: string | null): Promise<PersonRecord[]> {
    const q = query?.toLowerCase();
    return [...this.persons.values()]
      .filter(
        (p) =>
          p.userId === userId &&
          (!q ||
            p.email.includes(q) ||
            (p.displayName?.toLowerCase().includes(q) ?? false)),
      )
      .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
  }

  async listSuppressedEmails(userId: UserId): Promise<string[]> {
    return [...this.suppressed]
      .filter((key) => key.startsWith(`${userId}:`))
      .map((key) => key.slice(`${userId}:`.length));
  }

  async suppressEmail(userId: UserId, email: string): Promise<void> {
    this.suppressed.add(`${userId}:${email}`);
  }

  async replaceEventMeetings(
    eventId: string,
    rows: readonly MeetingSnapshot[],
  ): Promise<void> {
    await this.deleteEventMeetings(eventId);
    for (const row of rows) {
      this.meetings.set(`${row.personId}:${row.eventId}`, row);
    }
  }

  async deleteEventMeetings(eventId: string): Promise<void> {
    for (const [key, m] of this.meetings) {
      if (m.eventId === eventId) this.meetings.delete(key);
    }
  }

  async listMeetings(
    personId: string,
    options: { until?: Date; limit: number },
  ): Promise<MeetingSnapshot[]> {
    return [...this.meetings.values()]
      .filter(
        (m) =>
          m.personId === personId &&
          (!options.until || m.startAt < options.until),
      )
      .sort((a, b) => b.startAt.getTime() - a.startAt.getTime())
      .slice(0, options.limit);
  }

  async lastMeetingBefore(personId: string, at: Date): Promise<MeetingSnapshot | null> {
    const [last] = await this.listMeetings(personId, { until: at, limit: 1 });
    return last ?? null;
  }

  async nextMeetingAfter(personId: string, at: Date): Promise<MeetingSnapshot | null> {
    return (
      [...this.meetings.values()]
        .filter((m) => m.personId === personId && m.startAt >= at)
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())[0] ?? null
    );
  }

  async findNote(userId: UserId, noteId: string): Promise<NoteRecord | null> {
    const note = this.notes.get(noteId);
    return note && note.userId === userId ? note : null;
  }

  async findNoteByExternalRef(
    userId: UserId,
    externalRef: string,
  ): Promise<NoteRecord | null> {
    return (
      [...this.notes.values()].find(
        (n) => n.userId === userId && n.externalRef === externalRef,
      ) ?? null
    );
  }

  async saveNote(note: NoteRecord): Promise<void> {
    this.notes.set(note.id, note);
  }

  async listUnattachedNotes(userId: UserId): Promise<NoteRecord[]> {
    return [...this.notes.values()]
      .filter((n) => n.userId === userId && n.eventId === null)
      .sort((a, b) => b.noteAt.getTime() - a.noteAt.getTime());
  }

  async listNotesForPerson(personId: string): Promise<NoteRecord[]> {
    return [...this.notes.values()]
      .filter((n) => this.notePeople.has(`${n.id}:${personId}`))
      .sort((a, b) => b.noteAt.getTime() - a.noteAt.getTime());
  }

  async linkNotePeople(noteId: string, personIds: readonly string[]): Promise<void> {
    for (const personId of personIds) {
      this.notePeople.add(`${noteId}:${personId}`);
    }
  }

  readonly contactProfiles = new Map<string, ContactProfile>();

  async upsertContactProfiles(profiles: readonly ContactProfile[]): Promise<void> {
    for (const profile of profiles) {
      this.contactProfiles.set(`${profile.userId}:${profile.email}`, profile);
    }
  }

  async deleteContactProfilesByInstall(installId: string): Promise<void> {
    for (const [key, profile] of this.contactProfiles) {
      if (profile.installId === installId) this.contactProfiles.delete(key);
    }
  }

  async mapContactProfiles(
    userId: UserId,
    emails: readonly string[],
  ): Promise<Map<string, ContactProfile>> {
    const map = new Map<string, ContactProfile>();
    for (const email of emails) {
      const profile = this.contactProfiles.get(`${userId}:${email}`);
      if (profile) map.set(email, profile);
    }
    return map;
  }

  async getProjectionCursor(): Promise<Date | null> {
    return this.cursor;
  }

  async setProjectionCursor(at: Date): Promise<void> {
    this.cursor = at;
  }
}

export class FakeSchedulingRead implements SchedulingReadPort {
  /** eventId → event + row updatedAt. */
  readonly events = new Map<string, { event: ProjectableEvent; updatedAt: Date }>();
  private tick = 0;

  put(event: ProjectableEvent): void {
    this.events.set(event.id, {
      event,
      updatedAt: new Date(1_700_000_000_000 + ++this.tick * 1000),
    });
  }

  async listEventsForProjectionSince(
    cursor: Date | null,
    limit: number,
  ): Promise<ProjectionPage> {
    const rows = [...this.events.values()]
      .filter((r) => !cursor || r.updatedAt > cursor)
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
    return {
      events: rows.map((r) => r.event),
      cursor: rows.length > 0 ? rows[rows.length - 1].updatedAt : null,
    };
  }

  async getEventForProjection(eventId: string): Promise<ProjectableEvent | null> {
    return this.events.get(eventId)?.event ?? null;
  }

  async listEventsAround(
    userId: UserId,
    at: Date,
    windowMs: number,
  ): Promise<ProjectableEvent[]> {
    const start = at.getTime() - windowMs;
    const end = at.getTime() + windowMs;
    return [...this.events.values()]
      .map((r) => r.event)
      .filter(
        (e) =>
          e.ownerId === userId &&
          e.startAt.getTime() < end &&
          e.endAt.getTime() > start,
      );
  }
}

export class FakeInstalls implements InstallsPort {
  readonly rows = new Map<string, AppInstall>();

  async findById(id: string): Promise<AppInstall | null> {
    return this.rows.get(id) ?? null;
  }

  async save(install: AppInstall): Promise<void> {
    this.rows.set(install.id, install);
  }
}

export interface FakePeoplePorts extends PeoplePorts {
  readonly people: FakePeopleRepository;
  readonly events: FakeSchedulingRead;
  readonly selfEmails: Set<string>;
  readonly installs: FakeInstalls;
  contactsEntitled: boolean;
  contactsProviders: ContactsProviderPort[];
  accessToken: string | null;
}

export function makeFakePeoplePorts(
  now = new Date("2026-08-07T12:00:00Z"),
): FakePeoplePorts {
  let n = 0;
  const selfEmails = new Set<string>(["me@example.com"]);
  const ports: FakePeoplePorts = {
    people: new FakePeopleRepository(),
    events: new FakeSchedulingRead(),
    identity: { selfEmails: async () => [...selfEmails] },
    entitlements: { contacts: async () => ports.contactsEntitled },
    contactsProviders: [],
    installs: new FakeInstalls(),
    access: {
      access: async () =>
        ports.accessToken === null
          ? null
          : { kind: "bearer", token: ports.accessToken },
    },
    selfEmails,
    contactsEntitled: true,
    accessToken: "tok",
    newId: () => `ppl_${++n}`,
    now: () => now,
  };
  return ports;
}
