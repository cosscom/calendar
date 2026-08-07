import { describe, expect, it } from "vitest";

import { asUserId } from "@/server/shared";

import { type ProjectableEvent } from "./ports";
import { projectEvent, runProjectionSweep } from "./projection";
import { makeFakePeoplePorts } from "./testing/fakes";

const owner = asUserId("user_1");

const event = (overrides: Partial<ProjectableEvent> = {}): ProjectableEvent => ({
  id: "evt_1",
  ownerId: owner,
  title: "Roadmap sync",
  startAt: new Date("2026-08-07T09:00:00Z"),
  endAt: new Date("2026-08-07T10:00:00Z"),
  allDay: false,
  extras: {
    organizer: "me@example.com",
    attendees: [
      { email: "me@example.com" },
      { email: "ada@example.com", name: "Ada" },
      { email: "bob@example.com" },
    ],
  },
  deleted: false,
  ...overrides,
});

describe("projectEvent", () => {
  it("upserts people and meeting rows, skipping the user's own addresses", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());

    const persons = await ports.people.searchPeople(owner, null);
    expect(persons.map((p) => p.email).sort()).toEqual([
      "ada@example.com",
      "bob@example.com",
    ]);
    expect([...ports.people.meetings.values()]).toHaveLength(2);

    const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
    expect(ada?.displayName).toBe("Ada");
    expect(ada?.lastSeenAt).toEqual(new Date("2026-08-07T09:00:00Z"));
  });

  it("is idempotent — re-projection changes nothing", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());
    const personsBefore = await ports.people.searchPeople(owner, null);
    const meetingsBefore = [...ports.people.meetings.values()];

    await projectEvent(ports, event());
    expect(await ports.people.searchPeople(owner, null)).toEqual(personsBefore);
    expect([...ports.people.meetings.values()]).toEqual(meetingsBefore);
  });

  it("removes the meeting row when an attendee is removed", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());

    await projectEvent(
      ports,
      event({
        extras: { attendees: [{ email: "ada@example.com", name: "Ada" }] },
      }),
    );

    const meetings = [...ports.people.meetings.values()];
    expect(meetings).toHaveLength(1);
    const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
    expect(meetings[0].personId).toBe(ada!.id);
    // The person row stays — history-keeping is the timeline's job, not ours.
    expect(await ports.people.findPersonByEmail(owner, "bob@example.com")).not.toBeNull();
  });

  it("never projects a suppressed email", async () => {
    const ports = makeFakePeoplePorts();
    await ports.people.suppressEmail(owner, "ada@example.com");

    await projectEvent(ports, event());
    expect(await ports.people.findPersonByEmail(owner, "ada@example.com")).toBeNull();
    expect(
      (await ports.people.searchPeople(owner, null)).map((p) => p.email),
    ).toEqual(["bob@example.com"]);
  });

  it("projects nothing for a solo block, and clears prior rows", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());
    await projectEvent(ports, event({ extras: undefined }));

    expect([...ports.people.meetings.values()]).toHaveLength(0);
  });

  it("removes rows for a deleted event", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());
    await projectEvent(ports, event({ deleted: true }));

    expect([...ports.people.meetings.values()]).toHaveLength(0);
  });

  it("widens first/last seen and upgrades the display name", async () => {
    const ports = makeFakePeoplePorts();
    await projectEvent(ports, event());
    await projectEvent(
      ports,
      event({
        id: "evt_2",
        startAt: new Date("2026-08-09T09:00:00Z"),
        endAt: new Date("2026-08-09T10:00:00Z"),
        extras: { attendees: [{ email: "ada@example.com", name: "Ada Lovelace" }] },
      }),
    );

    const ada = await ports.people.findPersonByEmail(owner, "ada@example.com");
    expect(ada?.displayName).toBe("Ada Lovelace");
    expect(ada?.firstSeenAt).toEqual(new Date("2026-08-07T09:00:00Z"));
    expect(ada?.lastSeenAt).toEqual(new Date("2026-08-09T09:00:00Z"));
    expect(await ports.people.listMeetings(ada!.id, { limit: 10 })).toHaveLength(2);
  });
});

describe("runProjectionSweep", () => {
  it("pages through updated events and advances the cursor", async () => {
    const ports = makeFakePeoplePorts();
    ports.events.put(event({ id: "evt_1" }));
    ports.events.put(event({ id: "evt_2", title: "Planning" }));
    ports.events.put(event({ id: "evt_3", extras: undefined }));

    const first = await runProjectionSweep(ports, 2);
    expect(first.projected).toBe(3);
    expect([...ports.people.meetings.values()]).toHaveLength(4);

    // Nothing new since the cursor — the next sweep is a no-op.
    const second = await runProjectionSweep(ports, 2);
    expect(second.projected).toBe(0);

    // A later write moves past the cursor and gets picked up.
    ports.events.put(event({ id: "evt_1", deleted: true }));
    const third = await runProjectionSweep(ports, 2);
    expect(third.projected).toBe(1);
    expect([...ports.people.meetings.values()]).toHaveLength(2);
  });
});
