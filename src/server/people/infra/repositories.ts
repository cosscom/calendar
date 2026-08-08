/** Drizzle implementation of the people repository. */

import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import { type UserId, asUserId } from "@/server/shared";

import { type ParticipantRole } from "../domain";
import {
  type ContactProfile,
  type MeetingSnapshot,
  type NoteRecord,
  type NoteSource,
  type PeopleRepository,
  type PersonRecord,
} from "../application";
import {
  type MeetingNoteRow,
  type PersonMeetingRow,
  type PersonRow,
  contactProfiles,
  meetingNotes,
  notePeople,
  people,
  personMeetings,
  peopleProjectionCursor,
  peopleSuppressions,
} from "./schema";

const CURSOR_ROW_ID = "events";

const toPerson = (row: PersonRow): PersonRecord => ({
  id: row.id,
  userId: asUserId(row.userId),
  email: row.email,
  displayName: row.displayName,
  firstSeenAt: row.firstSeenAt,
  lastSeenAt: row.lastSeenAt,
});

const toMeeting = (row: PersonMeetingRow): MeetingSnapshot => ({
  personId: row.personId,
  eventId: row.eventId,
  title: row.title,
  startAt: row.startAt,
  endAt: row.endAt,
  allDay: row.allDay,
  role: row.role as ParticipantRole,
});

const toNote = (row: MeetingNoteRow): NoteRecord => ({
  id: row.id,
  userId: asUserId(row.userId),
  source: row.source as NoteSource,
  title: row.title,
  body: row.body,
  noteAt: row.noteAt,
  eventId: row.eventId,
  externalRef: row.externalRef,
  createdAt: row.createdAt,
});

export class DrizzlePeopleRepository implements PeopleRepository {
  constructor(private readonly db: Db = defaultDb) {}

  async findPerson(userId: UserId, personId: string): Promise<PersonRecord | null> {
    const [row] = await this.db
      .select()
      .from(people)
      .where(and(eq(people.id, personId), eq(people.userId, userId)))
      .limit(1);
    return row ? toPerson(row) : null;
  }

  async findPersonByEmail(
    userId: UserId,
    email: string,
  ): Promise<PersonRecord | null> {
    const [row] = await this.db
      .select()
      .from(people)
      .where(and(eq(people.userId, userId), eq(people.email, email)))
      .limit(1);
    return row ? toPerson(row) : null;
  }

  async savePerson(person: PersonRecord): Promise<void> {
    await this.db
      .insert(people)
      .values(person)
      .onConflictDoUpdate({
        target: people.id,
        set: {
          displayName: person.displayName,
          firstSeenAt: person.firstSeenAt,
          lastSeenAt: person.lastSeenAt,
        },
      });
  }

  async deletePerson(userId: UserId, personId: string): Promise<void> {
    await this.db
      .delete(people)
      .where(and(eq(people.id, personId), eq(people.userId, userId)));
  }

  async searchPeople(
    userId: UserId,
    query: string | null,
  ): Promise<PersonRecord[]> {
    const conditions = [eq(people.userId, userId)];
    if (query) {
      const pattern = `%${query.replace(/[%_\\]/g, "\\$&")}%`;
      conditions.push(
        or(ilike(people.email, pattern), ilike(people.displayName, pattern))!,
      );
    }
    const rows = await this.db
      .select()
      .from(people)
      .where(and(...conditions))
      .orderBy(desc(people.lastSeenAt), asc(people.id));
    return rows.map(toPerson);
  }

  async listSuppressedEmails(userId: UserId): Promise<string[]> {
    const rows = await this.db
      .select({ email: peopleSuppressions.email })
      .from(peopleSuppressions)
      .where(eq(peopleSuppressions.userId, userId));
    return rows.map((row) => row.email);
  }

  async suppressEmail(userId: UserId, email: string): Promise<void> {
    await this.db
      .insert(peopleSuppressions)
      .values({ userId, email })
      .onConflictDoNothing();
  }

  async replaceEventMeetings(
    eventId: string,
    rows: readonly MeetingSnapshot[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(personMeetings)
        .where(eq(personMeetings.eventId, eventId));
      if (rows.length > 0) await tx.insert(personMeetings).values([...rows]);
    });
  }

  async deleteEventMeetings(eventId: string): Promise<void> {
    await this.db
      .delete(personMeetings)
      .where(eq(personMeetings.eventId, eventId));
  }

  async listMeetings(
    personId: string,
    options: { until?: Date; limit: number },
  ): Promise<MeetingSnapshot[]> {
    const conditions = [eq(personMeetings.personId, personId)];
    if (options.until) conditions.push(lt(personMeetings.startAt, options.until));
    const rows = await this.db
      .select()
      .from(personMeetings)
      .where(and(...conditions))
      .orderBy(desc(personMeetings.startAt), asc(personMeetings.eventId))
      .limit(options.limit);
    return rows.map(toMeeting);
  }

  async lastMeetingBefore(
    personId: string,
    at: Date,
  ): Promise<MeetingSnapshot | null> {
    const [row] = await this.listMeetings(personId, { until: at, limit: 1 });
    return row ?? null;
  }

  async nextMeetingAfter(
    personId: string,
    at: Date,
  ): Promise<MeetingSnapshot | null> {
    const [row] = await this.db
      .select()
      .from(personMeetings)
      .where(
        and(
          eq(personMeetings.personId, personId),
          gte(personMeetings.startAt, at),
        ),
      )
      .orderBy(asc(personMeetings.startAt), asc(personMeetings.eventId))
      .limit(1);
    return row ? toMeeting(row) : null;
  }

  async findNote(userId: UserId, noteId: string): Promise<NoteRecord | null> {
    const [row] = await this.db
      .select()
      .from(meetingNotes)
      .where(and(eq(meetingNotes.id, noteId), eq(meetingNotes.userId, userId)))
      .limit(1);
    return row ? toNote(row) : null;
  }

  async findNoteByExternalRef(
    userId: UserId,
    externalRef: string,
  ): Promise<NoteRecord | null> {
    const [row] = await this.db
      .select()
      .from(meetingNotes)
      .where(
        and(
          eq(meetingNotes.userId, userId),
          eq(meetingNotes.externalRef, externalRef),
        ),
      )
      .limit(1);
    return row ? toNote(row) : null;
  }

  async saveNote(note: NoteRecord): Promise<void> {
    await this.db
      .insert(meetingNotes)
      .values(note)
      .onConflictDoUpdate({
        target: meetingNotes.id,
        set: { title: note.title, body: note.body, noteAt: note.noteAt, eventId: note.eventId },
      });
  }

  async listUnattachedNotes(userId: UserId): Promise<NoteRecord[]> {
    const rows = await this.db
      .select()
      .from(meetingNotes)
      .where(and(eq(meetingNotes.userId, userId), isNull(meetingNotes.eventId)))
      .orderBy(desc(meetingNotes.noteAt), asc(meetingNotes.id));
    return rows.map(toNote);
  }

  async listNotesForPerson(personId: string): Promise<NoteRecord[]> {
    const links = await this.db
      .select({ noteId: notePeople.noteId })
      .from(notePeople)
      .where(eq(notePeople.personId, personId));
    if (links.length === 0) return [];

    const rows = await this.db
      .select()
      .from(meetingNotes)
      .where(inArray(meetingNotes.id, links.map((l) => l.noteId)))
      .orderBy(desc(meetingNotes.noteAt), asc(meetingNotes.id));
    return rows.map(toNote);
  }

  async linkNotePeople(
    noteId: string,
    personIds: readonly string[],
  ): Promise<void> {
    if (personIds.length === 0) return;
    await this.db
      .insert(notePeople)
      .values(personIds.map((personId) => ({ noteId, personId })))
      .onConflictDoNothing();
  }

  async getProjectionCursor(): Promise<Date | null> {
    const [row] = await this.db
      .select()
      .from(peopleProjectionCursor)
      .where(eq(peopleProjectionCursor.id, CURSOR_ROW_ID))
      .limit(1);
    return row?.updatedThrough ?? null;
  }

  async setProjectionCursor(at: Date): Promise<void> {
    await this.db
      .insert(peopleProjectionCursor)
      .values({ id: CURSOR_ROW_ID, updatedThrough: at })
      .onConflictDoUpdate({
        target: peopleProjectionCursor.id,
        set: { updatedThrough: at },
      });
  }

  async upsertContactProfiles(
    profiles: readonly ContactProfile[],
  ): Promise<void> {
    if (profiles.length === 0) return;
    await this.db
      .insert(contactProfiles)
      .values(
        profiles.map((profile) => ({
          id: `${profile.installId}:${profile.email}`,
          userId: profile.userId,
          installId: profile.installId,
          email: profile.email,
          displayName: profile.displayName,
          photoUrl: profile.photoUrl,
          updatedAt: new Date(),
        })),
      )
      .onConflictDoUpdate({
        target: [contactProfiles.userId, contactProfiles.email],
        set: {
          installId: sql`excluded.install_id`,
          displayName: sql`excluded.display_name`,
          photoUrl: sql`excluded.photo_url`,
          updatedAt: new Date(),
        },
      });
  }

  async deleteContactProfilesByInstall(installId: string): Promise<void> {
    await this.db
      .delete(contactProfiles)
      .where(eq(contactProfiles.installId, installId));
  }

  async mapContactProfiles(
    userId: UserId,
    emails: readonly string[],
  ): Promise<Map<string, ContactProfile>> {
    if (emails.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(contactProfiles)
      .where(
        and(
          eq(contactProfiles.userId, userId),
          inArray(contactProfiles.email, [...emails]),
        ),
      );
    return new Map(
      rows.map((row) => [
        row.email,
        {
          userId: asUserId(row.userId),
          email: row.email,
          displayName: row.displayName,
          photoUrl: row.photoUrl,
          installId: row.installId,
        },
      ]),
    );
  }
}
