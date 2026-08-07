/**
 * Notes import: parse, dedupe by content hash, attach to a unique high-scoring
 * event within ±2h — else the note lands in the review tray.
 */

import { type Result, type UserId, err, ok } from "@/server/shared";

import {
  ATTACH_WINDOW_MS,
  type AttachCandidate,
  type PeopleError,
  extractParticipants,
  notEntitled,
  parseNoteFile,
  pickAttachTarget,
  withoutEmails,
} from "../domain";
import { type NoteRecord, type PeoplePorts } from "./ports";
import { projectEvent } from "./projection";
import { linkEventPeople } from "./queries";

export interface NoteFileInput {
  readonly filename: string;
  readonly content: string;
}

export interface ImportReport {
  readonly imported: number;
  readonly attached: number;
  readonly duplicates: number;
  readonly noteIds: string[];
}

export async function importNotes(
  ports: PeoplePorts,
  callerId: UserId,
  files: readonly NoteFileInput[],
): Promise<Result<ImportReport, PeopleError>> {
  if (!(await ports.entitlements.contacts(callerId))) return err(notEntitled());

  const excluded = [
    ...(await ports.identity.selfEmails(callerId)),
    ...(await ports.people.listSuppressedEmails(callerId)),
  ];

  let imported = 0;
  let attached = 0;
  let duplicates = 0;
  const noteIds: string[] = [];

  for (const file of files) {
    const parsed = parseNoteFile(file.filename, file.content);
    if (await ports.people.findNoteByExternalRef(callerId, parsed.externalRef)) {
      duplicates++;
      continue;
    }

    const noteAt = parsed.noteAt ?? ports.now();
    const around = await ports.events.listEventsAround(
      callerId,
      noteAt,
      ATTACH_WINDOW_MS,
    );
    const candidates = around.filter((e) => !e.deleted);
    const target = pickAttachTarget(
      { title: parsed.title, body: parsed.body },
      candidates.map(
        (e): AttachCandidate => ({
          eventId: e.id,
          title: e.title,
          participants: withoutEmails(extractParticipants(e.extras), excluded),
        }),
      ),
    );

    const note: NoteRecord = {
      id: ports.newId(),
      userId: callerId,
      source: "import",
      title: parsed.title,
      body: parsed.body,
      noteAt,
      eventId: target,
      externalRef: parsed.externalRef,
      createdAt: ports.now(),
    };
    await ports.people.saveNote(note);
    imported++;
    noteIds.push(note.id);

    if (target) {
      const event = candidates.find((e) => e.id === target);
      if (event) {
        await projectEvent(ports, event);
        await linkEventPeople(ports, callerId, note.id, event.extras);
      }
      attached++;
    }
  }

  return ok({ imported, attached, duplicates, noteIds });
}
