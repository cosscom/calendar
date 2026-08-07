import { describe, expect, it } from "vitest";

import { asUserId, unwrap } from "@/server/shared";

import { importNotes } from "./import";
import { type ProjectableEvent } from "./ports";
import { attachNote, listUnattachedNotes } from "./queries";
import { makeFakePeoplePorts } from "./testing/fakes";

const owner = asUserId("user_1");

const meeting = (overrides: Partial<ProjectableEvent> = {}): ProjectableEvent => ({
  id: "evt_1",
  ownerId: owner,
  title: "Roadmap sync",
  startAt: new Date("2026-08-07T09:00:00Z"),
  endAt: new Date("2026-08-07T10:00:00Z"),
  allDay: false,
  extras: {
    attendees: [
      { email: "me@example.com" },
      { email: "ada@example.com", name: "Ada Lovelace" },
    ],
  },
  deleted: false,
  ...overrides,
});

const noteFile = (body = "Ada Lovelace will own the doc.") => ({
  filename: "roadmap.md",
  content: `---\ntitle: Roadmap sync\ndate: 2026-08-07T09:30:00Z\n---\n${body}`,
});

describe("importNotes", () => {
  it("is gated on the contacts entitlement", async () => {
    const ports = makeFakePeoplePorts();
    ports.contactsEntitled = false;

    const result = await importNotes(ports, owner, [noteFile()]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.type).toBe("NotEntitled");
  });

  it("attaches to the unique high-scoring event and links its people", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting());
    ports.events.put(meeting({ id: "evt_2", title: "Focus block", extras: undefined }));

    const report = unwrap(await importNotes(ports, owner, [noteFile()]));
    expect(report).toMatchObject({ imported: 1, attached: 1, duplicates: 0 });

    const note = await ports.people.findNote(owner, report.noteIds[0]);
    expect(note?.eventId).toBe("evt_1");
    expect(note?.title).toBe("Roadmap sync");
    expect(note?.noteAt).toEqual(new Date("2026-08-07T09:30:00Z"));

    const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
    expect(await ports.people.listNotesForPerson(ada!.id)).toHaveLength(1);
  });

  it("leaves an ambiguous note in the review tray", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting({ id: "evt_1" }));
    ports.events.put(meeting({ id: "evt_2" }));

    const report = unwrap(await importNotes(ports, owner, [noteFile()]));
    expect(report).toMatchObject({ imported: 1, attached: 0 });

    const tray = unwrap(await listUnattachedNotes(ports, owner));
    expect(tray.map((n) => n.id)).toEqual(report.noteIds);
  });

  it("leaves a note with no nearby events in the tray", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(
      meeting({
        startAt: new Date("2026-08-07T15:00:00Z"),
        endAt: new Date("2026-08-07T16:00:00Z"),
      }),
    );

    const report = unwrap(await importNotes(ports, owner, [noteFile()]));
    expect(report.attached).toBe(0);
  });

  it("dedupes re-imports by content hash", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting());

    await importNotes(ports, owner, [noteFile()]);
    const again = unwrap(await importNotes(ports, owner, [noteFile()]));
    expect(again).toMatchObject({ imported: 0, duplicates: 1 });
    expect(ports.people.notes.size).toBe(1);
  });

  it("falls back to now() for an undated note", async () => {
    const now = new Date("2026-08-07T09:30:00Z");
    const ports = makeFakePeoplePorts(now);
    ports.events.put(meeting());

    const report = unwrap(
      await importNotes(ports, owner, [
        { filename: "musings.md", content: "Ada Lovelace said roadmap sync went well" },
      ]),
    );
    const note = await ports.people.findNote(owner, report.noteIds[0]);
    expect(note?.noteAt).toEqual(now);
    expect(note?.eventId).toBe("evt_1");
  });
});

describe("attachNote (review tray)", () => {
  it("attaches a tray note by hand and links the event's people", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting({ id: "evt_1" }));
    ports.events.put(meeting({ id: "evt_2" }));
    const report = unwrap(await importNotes(ports, owner, [noteFile()]));
    const noteId = report.noteIds[0];

    const attached = unwrap(await attachNote(ports, owner, noteId, "evt_2"));
    expect(attached.eventId).toBe("evt_2");
    expect(unwrap(await listUnattachedNotes(ports, owner))).toHaveLength(0);

    const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
    expect(await ports.people.listNotesForPerson(ada!.id)).toHaveLength(1);
  });

  it("refuses someone else's event", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting({ id: "evt_1", ownerId: asUserId("user_2") }));
    const report = unwrap(await importNotes(ports, owner, [noteFile()]));

    const result = await attachNote(ports, owner, report.noteIds[0], "evt_1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.type).toBe("EventNotFound");
  });

  it("refuses an unknown note", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(meeting());

    const result = await attachNote(ports, owner, "nope", "evt_1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.type).toBe("NoteNotFound");
  });

  it("is gated on the contacts entitlement", async () => {
    const ports = makeFakePeoplePorts();
    ports.contactsEntitled = false;

    const tray = await listUnattachedNotes(ports, owner);
    expect(tray.ok).toBe(false);
    const attach = await attachNote(ports, owner, "n1", "e1");
    expect(attach.ok).toBe(false);
  });
});
