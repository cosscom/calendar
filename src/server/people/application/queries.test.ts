import { describe, expect, it } from "vitest";

import { asUserId, unwrap } from "@/server/shared";

import { type ProjectableEvent } from "./ports";
import { projectEvent } from "./projection";
import {
  listPeople,
  personPeek,
  personTimeline,
  removePerson,
} from "./queries";
import { type FakePeoplePorts, makeFakePeoplePorts } from "./testing/fakes";

const owner = asUserId("user_1");
const now = new Date("2026-08-07T12:00:00Z");

const meetingWithAda = (
  id: string,
  startAt: Date,
  title = "1:1",
): ProjectableEvent => ({
  id,
  ownerId: owner,
  title,
  startAt,
  endAt: new Date(startAt.getTime() + 60 * 60 * 1000),
  allDay: false,
  extras: { attendees: [{ email: "ada@example.com", name: "Ada" }] },
  deleted: false,
});

async function seedAda(ports: FakePeoplePorts): Promise<string> {
  await projectEvent(ports, meetingWithAda("evt_past2", new Date("2026-08-01T09:00:00Z")));
  await projectEvent(ports, meetingWithAda("evt_past1", new Date("2026-08-05T09:00:00Z")));
  await projectEvent(ports, meetingWithAda("evt_next1", new Date("2026-08-08T09:00:00Z")));
  await projectEvent(ports, meetingWithAda("evt_next2", new Date("2026-08-12T09:00:00Z")));
  const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
  return ada!.id;
}

describe("personPeek", () => {
  it("returns exactly the last and next meeting — and is never gated", async () => {
    const ports = makeFakePeoplePorts(now);
    ports.contactsEntitled = false;
    const adaId = await seedAda(ports);

    const peek = unwrap(await personPeek(ports, owner, adaId));
    expect(peek.lastMeeting?.eventId).toBe("evt_past1");
    expect(peek.nextMeeting?.eventId).toBe("evt_next1");
  });

  it("errors for an unknown or foreign person", async () => {
    const ports = makeFakePeoplePorts(now);
    const adaId = await seedAda(ports);

    const foreign = await personPeek(ports, asUserId("user_2"), adaId);
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.error.type).toBe("PersonNotFound");
  });
});

describe("personTimeline", () => {
  it("is gated on the contacts entitlement", async () => {
    const ports = makeFakePeoplePorts(now);
    ports.contactsEntitled = false;
    const adaId = await seedAda(ports);

    const result = await personTimeline(ports, owner, adaId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.type).toBe("NotEntitled");
  });

  it("returns the full history newest-first, paginated by startAt", async () => {
    const ports = makeFakePeoplePorts(now);
    const adaId = await seedAda(ports);

    const page1 = unwrap(await personTimeline(ports, owner, adaId, { limit: 2 }));
    expect(page1.meetings.map((m) => m.eventId)).toEqual([
      "evt_next2",
      "evt_next1",
    ]);

    const page2 = unwrap(
      await personTimeline(ports, owner, adaId, {
        limit: 2,
        until: page1.meetings[1].startAt,
      }),
    );
    expect(page2.meetings.map((m) => m.eventId)).toEqual([
      "evt_past1",
      "evt_past2",
    ]);
  });
});

describe("listPeople", () => {
  it("orders by lastSeenAt and filters by name or email", async () => {
    const ports = makeFakePeoplePorts(now);
    await seedAda(ports);
    await projectEvent(ports, {
      ...meetingWithAda("evt_bob", new Date("2026-08-06T09:00:00Z")),
      extras: { attendees: [{ email: "bob@example.com", name: "Bob" }] },
    });

    const all = await listPeople(ports, owner);
    expect(all.map((p) => p.email)).toEqual([
      "ada@example.com",
      "bob@example.com",
    ]);
    expect(await listPeople(ports, owner, "bob")).toHaveLength(1);
    expect(await listPeople(ports, owner, "  ")).toHaveLength(2);
    expect(await listPeople(ports, owner, "nobody")).toHaveLength(0);
  });
});

describe("removePerson", () => {
  it("deletes, suppresses, and survives re-projection", async () => {
    const ports = makeFakePeoplePorts(now);
    const adaId = await seedAda(ports);

    unwrap(await removePerson(ports, owner, adaId));
    expect(await ports.people.findPersonByEmail(owner, "ada@example.com")).toBeNull();
    expect([...ports.people.meetings.values()]).toHaveLength(0);

    await projectEvent(ports, meetingWithAda("evt_new", new Date("2026-08-09T09:00:00Z")));
    expect(await ports.people.findPersonByEmail(owner, "ada@example.com")).toBeNull();
  });
});
