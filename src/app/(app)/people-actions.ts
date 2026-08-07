"use server";

/**
 * Server actions for the people surface. Same shape as
 * `calendar/connections-actions.ts`: resolve the caller, call one use case,
 * return a serialisable result — dates cross the wire as ISO strings.
 */

import { requireUser } from "@/server/identity";
import { people } from "@/server/people";
import { asUserId, type UserId } from "@/server/shared";

import type { ActionResult } from "./calendar/types";

async function callerId(): Promise<UserId> {
  const user = await requireUser();
  return asUserId(user.id);
}

const failure = <T,>(error: {
  type: string;
  message: string;
}): ActionResult<T> => ({
  ok: false,
  error: { type: error.type, message: error.message },
});

export interface PersonDTO {
  id: string;
  email: string;
  displayName: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface MeetingDTO {
  eventId: string;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  role: string;
}

export interface NoteDTO {
  id: string;
  source: string;
  title: string;
  body: string;
  noteAt: string;
  eventId: string | null;
  createdAt: string;
}

const toPersonDTO = (p: {
  id: string;
  email: string;
  displayName: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
}): PersonDTO => ({
  id: p.id,
  email: p.email,
  displayName: p.displayName,
  firstSeenAt: p.firstSeenAt.toISOString(),
  lastSeenAt: p.lastSeenAt.toISOString(),
});

const toMeetingDTO = (m: {
  eventId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  role: string;
}): MeetingDTO => ({
  eventId: m.eventId,
  title: m.title,
  startAt: m.startAt.toISOString(),
  endAt: m.endAt.toISOString(),
  allDay: m.allDay,
  role: m.role,
});

const toNoteDTO = (n: {
  id: string;
  source: string;
  title: string;
  body: string;
  noteAt: Date;
  eventId: string | null;
  createdAt: Date;
}): NoteDTO => ({
  id: n.id,
  source: n.source,
  title: n.title,
  body: n.body,
  noteAt: n.noteAt.toISOString(),
  eventId: n.eventId,
  createdAt: n.createdAt.toISOString(),
});

export async function listPeopleAction(
  query?: string,
): Promise<ActionResult<PersonDTO[]>> {
  const caller = await callerId();
  const rows = await people.listPeople(caller, query);
  return { ok: true, data: rows.map(toPersonDTO) };
}

export async function personPeekAction(
  personId: string,
): Promise<
  ActionResult<{
    person: PersonDTO;
    lastMeeting: MeetingDTO | null;
    nextMeeting: MeetingDTO | null;
  }>
> {
  const caller = await callerId();
  const result = await people.personPeek(caller, personId);
  if (!result.ok) return failure(result.error);
  return {
    ok: true,
    data: {
      person: toPersonDTO(result.value.person),
      lastMeeting: result.value.lastMeeting
        ? toMeetingDTO(result.value.lastMeeting)
        : null,
      nextMeeting: result.value.nextMeeting
        ? toMeetingDTO(result.value.nextMeeting)
        : null,
    },
  };
}

export async function personTimelineAction(
  personId: string,
  until?: string,
): Promise<
  ActionResult<{ person: PersonDTO; meetings: MeetingDTO[]; notes: NoteDTO[] }>
> {
  const caller = await callerId();
  const result = await people.personTimeline(caller, personId, {
    until: until ? new Date(until) : undefined,
  });
  if (!result.ok) return failure(result.error);
  return {
    ok: true,
    data: {
      person: toPersonDTO(result.value.person),
      meetings: result.value.meetings.map(toMeetingDTO),
      notes: result.value.notes.map(toNoteDTO),
    },
  };
}

export async function removePersonAction(
  personId: string,
): Promise<ActionResult<null>> {
  const caller = await callerId();
  const result = await people.removePerson(caller, personId);
  return result.ok ? { ok: true, data: null } : failure(result.error);
}

export async function listUnattachedNotesAction(): Promise<
  ActionResult<NoteDTO[]>
> {
  const caller = await callerId();
  const result = await people.listUnattachedNotes(caller);
  if (!result.ok) return failure(result.error);
  return { ok: true, data: result.value.map(toNoteDTO) };
}

export async function attachNoteAction(
  noteId: string,
  eventId: string,
): Promise<ActionResult<NoteDTO>> {
  const caller = await callerId();
  const result = await people.attachNote(caller, noteId, eventId);
  if (!result.ok) return failure(result.error);
  return { ok: true, data: toNoteDTO(result.value) };
}

export async function importNotesAction(
  files: Array<{ filename: string; content: string }>,
): Promise<
  ActionResult<{ imported: number; attached: number; duplicates: number }>
> {
  const caller = await callerId();
  const result = await people.importNotes(caller, files);
  if (!result.ok) return failure(result.error);
  const { imported, attached, duplicates } = result.value;
  return { ok: true, data: { imported, attached, duplicates } };
}
