import { beforeEach, describe, expect, it } from "vitest";

import {
  asCalendarId,
  asEventId,
  asUserId,
  parseInstant,
} from "@/server/shared";

import { type Event, type EventWhen } from "../domain";
import { createCalendar } from "./calendars";
import {
  createEvent,
  deleteEvent,
  getEvent,
  listEventsInRange,
  updateEvent,
} from "./events";
import { setDefaultCalendar } from "./preferences";
import { ensureUserProvisioned } from "./provisioning";
import { type FakePorts, makeFakePorts } from "./testing/fakes";

const alice = asUserId("alice");
const mallory = asUserId("mallory");

const timed = (
  start = "2026-08-07T09:00:00Z",
  end = "2026-08-07T10:00:00Z",
): EventWhen => ({ allDay: false, start, end });

const allDay = (start = "2026-08-07", end = "2026-08-08"): EventWhen => ({
  allDay: true,
  start,
  end,
});

const range = (start: string, end: string) => ({
  start: parseInstant(start),
  end: parseInstant(end),
});

let ports: FakePorts;

async function provision(user = alice) {
  const r = await ensureUserProvisioned(ports, user);
  if (!r.ok) throw new Error(r.error.type);
  return r.value;
}

async function create(user = alice, when: EventWhen = timed(), input = {}) {
  const r = await createEvent(ports, user, { title: "Standup", when, ...input });
  if (!r.ok) throw new Error(r.error.type);
  return r.value;
}

beforeEach(() => {
  ports = makeFakePorts();
});

describe("createEvent", () => {
  it("lands in the user's native calendar when no calendar is named", async () => {
    const { calendar } = await provision();
    const event = await create();
    expect(event.calendarId).toBe(calendar.id);
    expect(event.ownerId).toBe(alice);
    expect(event.origin).toEqual({ type: "local" });
  });

  it("prefers the default calendar over the native one", async () => {
    await provision();
    const second = await createCalendar(ports, alice, { name: "Personal" });
    if (!second.ok) throw new Error(second.error.type);
    await setDefaultCalendar(ports, alice, second.value.id);

    expect((await create()).calendarId).toBe(second.value.id);
  });

  it("honours an explicit calendar over the default", async () => {
    await provision();
    const second = await createCalendar(ports, alice, { name: "Personal" });
    if (!second.ok) throw new Error(second.error.type);

    const event = await create(alice, timed(), { calendarId: second.value.id });
    expect(event.calendarId).toBe(second.value.id);
  });

  it("falls back to the native calendar when the default is dangling", async () => {
    const { calendar } = await provision();
    await ports.preferences.save({
      userId: alice,
      defaultCalendarId: asCalendarId("cal_gone"),
      onboardedAt: null,
    });
    expect((await create()).calendarId).toBe(calendar.id);
  });

  it("refuses to create in another user's calendar", async () => {
    const { calendar: aliceCal } = await provision(alice);
    await provision(mallory);

    const r = await createEvent(ports, mallory, {
      title: "Sneaky",
      when: timed(),
      calendarId: aliceCal.id,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
    expect(ports.events.rows.size).toBe(0);
  });

  it("fails when the user has no calendar at all", async () => {
    const r = await createEvent(ports, alice, { title: "X", when: timed() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("NoDefaultCalendar");
  });

  it("does not persist an event that fails an invariant", async () => {
    await provision();
    const r = await createEvent(ports, alice, {
      title: "Backwards",
      when: timed("2026-08-07T10:00:00Z", "2026-08-07T09:00:00Z"),
    });
    expect(r.ok).toBe(false);
    expect(ports.events.rows.size).toBe(0);
  });

  it("stores an all-day event with its exclusive end", async () => {
    await provision();
    const event = await create(alice, allDay("2026-08-07", "2026-08-08"));
    expect(event.allDay).toBe(true);
    expect(event.end).toBe("2026-08-08");
  });
});

describe("updateEvent", () => {
  it("patches an owned event", async () => {
    await provision();
    const event = await create();
    const r = await updateEvent(ports, alice, event.id, { title: "Renamed" });
    expect(r.ok).toBe(true);
    expect(ports.events.rows.get(event.id)?.title).toBe("Renamed");
  });

  it("refuses another user's event, reporting not-found", async () => {
    await provision(alice);
    await provision(mallory);
    const event = await create(alice);

    const r = await updateEvent(ports, mallory, event.id, { title: "Mine" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("EventNotFound");
    expect(ports.events.rows.get(event.id)?.title).toBe("Standup");
  });

  it("refuses a move into another user's calendar", async () => {
    const { calendar: aliceCal } = await provision(alice);
    await provision(mallory);
    const mallorysEvent = await create(mallory);

    const r = await updateEvent(ports, mallory, mallorysEvent.id, {
      calendarId: aliceCal.id,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
  });

  it("allows a move between the caller's own calendars", async () => {
    await provision();
    const event = await create();
    const second = await createCalendar(ports, alice, { name: "Personal" });
    if (!second.ok) throw new Error(second.error.type);

    const r = await updateEvent(ports, alice, event.id, {
      calendarId: second.value.id,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.calendarId).toBe(second.value.id);
  });

  it("rejects an unknown event", async () => {
    const r = await updateEvent(ports, alice, asEventId("nope"), {
      title: "X",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("EventNotFound");
  });

  it("rejects a synced event (temporary milestone-2 guard)", async () => {
    await provision();
    const event = await create();
    const mirrored: Event = {
      ...event,
      origin: {
        type: "synced",
        provider: "google",
        externalId: "g_1",
        etag: null,
      },
    };
    await ports.events.save(mirrored);

    const r = await updateEvent(ports, alice, event.id, { title: "Nope" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("SyncedEventReadOnly");
  });

  it("does not persist an invalid patch", async () => {
    await provision();
    const event = await create();
    const r = await updateEvent(ports, alice, event.id, {
      when: timed("2026-08-07T12:00:00Z", "2026-08-07T11:00:00Z"),
    });
    expect(r.ok).toBe(false);
    expect(ports.events.rows.get(event.id)?.start).toBe(event.start);
  });
});

describe("deleteEvent", () => {
  it("deletes an owned event", async () => {
    await provision();
    const event = await create();
    const r = await deleteEvent(ports, alice, event.id);
    expect(r.ok).toBe(true);
    expect(ports.events.rows.size).toBe(0);
  });

  it("refuses another user's event", async () => {
    await provision(alice);
    const event = await create(alice);
    const r = await deleteEvent(ports, mallory, event.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("EventNotFound");
    expect(ports.events.rows.size).toBe(1);
  });

  it("refuses a synced event", async () => {
    await provision();
    const event = await create();
    await ports.events.save({
      ...event,
      origin: {
        type: "synced",
        provider: "google",
        externalId: "g_1",
        etag: null,
      },
    });
    const r = await deleteEvent(ports, alice, event.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("SyncedEventReadOnly");
    expect(ports.events.rows.size).toBe(1);
  });
});

describe("getEvent", () => {
  it("returns an owned event and hides everyone else's", async () => {
    await provision();
    const event = await create();
    const mine = await getEvent(ports, alice, event.id);
    expect(mine.ok).toBe(true);
    expect((await getEvent(ports, mallory, event.id)).ok).toBe(false);
  });
});

describe("listEventsInRange", () => {
  it("returns overlapping events and excludes the rest", async () => {
    await provision();
    const inside = await create(
      alice,
      timed("2026-08-07T09:00:00Z", "2026-08-07T10:00:00Z"),
    );
    await create(alice, timed("2026-08-20T09:00:00Z", "2026-08-20T10:00:00Z"));

    const r = await listEventsInRange(ports, alice, {
      range: range("2026-08-07", "2026-08-08"),
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.map((e) => e.id)).toEqual([inside.id]);
  });

  it("includes an event straddling the range boundary", async () => {
    await provision();
    await create(alice, timed("2026-08-06T23:00:00Z", "2026-08-07T01:00:00Z"));
    const r = await listEventsInRange(ports, alice, {
      range: range("2026-08-07", "2026-08-08"),
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value).toHaveLength(1);
  });

  it("excludes a one-day banner from the next day (exclusive end)", async () => {
    await provision();
    await create(alice, allDay("2026-08-07", "2026-08-08"));

    const same = await listEventsInRange(ports, alice, {
      range: range("2026-08-07", "2026-08-08"),
    });
    const next = await listEventsInRange(ports, alice, {
      range: range("2026-08-08", "2026-08-09"),
    });
    if (!same.ok || !next.ok) throw new Error("expected ok");
    expect(same.value).toHaveLength(1);
    expect(next.value).toHaveLength(0);
  });

  it("never returns another user's events", async () => {
    await provision(alice);
    await provision(mallory);
    await create(alice);

    const r = await listEventsInRange(ports, mallory, {
      range: range("2026-08-01", "2026-09-01"),
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value).toHaveLength(0);
  });

  it("narrows to named calendars", async () => {
    await provision();
    const second = await createCalendar(ports, alice, { name: "Personal" });
    if (!second.ok) throw new Error(second.error.type);
    await create(alice);
    const other = await create(alice, timed(), {
      calendarId: second.value.id,
    });

    const r = await listEventsInRange(ports, alice, {
      range: range("2026-08-01", "2026-09-01"),
      calendarIds: [second.value.id],
    });
    if (!r.ok) throw new Error(r.error.type);
    expect(r.value.map((e) => e.id)).toEqual([other.id]);
  });

  it("refuses a filter naming someone else's calendar", async () => {
    const { calendar } = await provision(alice);
    await provision(mallory);

    const r = await listEventsInRange(ports, mallory, {
      range: range("2026-08-01", "2026-09-01"),
      calendarIds: [calendar.id],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("CalendarNotOwned");
  });

  it("rejects an inverted range", async () => {
    const r = await listEventsInRange(ports, alice, {
      range: range("2026-08-08", "2026-08-07"),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidInterval");
  });
});
