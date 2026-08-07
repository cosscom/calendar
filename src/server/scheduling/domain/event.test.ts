import { describe, expect, it } from "vitest";

import {
  asCalendarId,
  asEventId,
  asUserId,
  parseInstant,
} from "@/server/shared";

import {
  type Event,
  type EventWhen,
  allDayEndFor,
  applyPatch,
  assertDeletable,
  assertCalendarMoveAllowed,
  assertOwnsEvent,
  eventInterval,
  isAllDay,
  isTimed,
  makeEvent,
  overlapsRange,
  validateWhen,
} from "./event";
import { type SyncedOrigin, localOrigin } from "./origin";

const owner = asUserId("user_1");
const other = asUserId("user_2");
const calendar = asCalendarId("cal_1");

const timed = (
  start = "2026-08-07T09:00:00+01:00",
  end = "2026-08-07T10:00:00+01:00",
): EventWhen => ({ allDay: false, start, end });

const allDay = (start = "2026-08-07", end = "2026-08-08"): EventWhen => ({
  allDay: true,
  start,
  end,
});

function build(when: EventWhen, overrides: Record<string, unknown> = {}): Event {
  const r = makeEvent({
    id: asEventId("evt_1"),
    calendarId: calendar,
    ownerId: owner,
    title: "Standup",
    when,
    ...overrides,
  });
  if (!r.ok) throw new Error(`expected ok, got ${r.error.type}`);
  return r.value;
}

const synced: SyncedOrigin = {
  type: "synced",
  provider: "google",
  externalId: "g_123",
  etag: '"abc"',
};

describe("validateWhen — timed", () => {
  it("accepts an end after the start", () => {
    expect(validateWhen(timed()).ok).toBe(true);
  });

  it("rejects an end before the start", () => {
    const r = validateWhen(
      timed("2026-08-07T10:00:00+01:00", "2026-08-07T09:00:00+01:00"),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidInterval");
  });

  it("rejects a zero-length event", () => {
    const at = "2026-08-07T09:00:00+01:00";
    const r = validateWhen(timed(at, at));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidInterval");
  });

  it("accepts a cross-midnight event", () => {
    const r = validateWhen(
      timed("2026-08-07T23:30:00Z", "2026-08-08T00:30:00Z"),
    );
    expect(r.ok).toBe(true);
  });

  it("accepts a multi-day event", () => {
    expect(
      validateWhen(timed("2026-08-07T09:00:00Z", "2026-08-11T09:00:00Z")).ok,
    ).toBe(true);
  });

  it("compares absolute time, not wall clock, across offsets", () => {
    // 09:00+02:00 is 07:00Z — earlier than 08:00Z despite the larger wall time.
    const r = validateWhen(timed("2026-08-07T09:00:00+02:00", "2026-08-07T08:00:00Z"));
    expect(r.ok).toBe(true);
  });

  it("rejects a wall-clock-later end that is absolutely earlier", () => {
    const r = validateWhen(timed("2026-08-07T09:00:00Z", "2026-08-07T10:00:00+02:00"));
    expect(r.ok).toBe(false);
  });

  it("rejects date-only instants on the timed arm", () => {
    const r = validateWhen(timed("2026-08-07", "2026-08-08"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("MixedInstantKinds");
  });

  it("rejects an unparseable instant", () => {
    const r = validateWhen(timed("not-a-time", "2026-08-07T10:00:00Z"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("MalformedInstant");
  });
});

describe("validateWhen — all-day (exclusive end)", () => {
  it("accepts a single day as start + 1", () => {
    expect(validateWhen(allDay("2026-08-07", "2026-08-08")).ok).toBe(true);
    expect(allDayEndFor("2026-08-07")).toBe("2026-08-08");
  });

  it("rejects an end equal to the start — that is a zero-day banner", () => {
    const r = validateWhen(allDay("2026-08-07", "2026-08-07"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidInterval");
  });

  it("rejects an end before the start", () => {
    expect(validateWhen(allDay("2026-08-08", "2026-08-07")).ok).toBe(false);
  });

  it("accepts a multi-day span", () => {
    expect(validateWhen(allDay("2026-08-07", "2026-08-12")).ok).toBe(true);
    expect(allDayEndFor("2026-08-07", 5)).toBe("2026-08-12");
  });

  it("crosses a month boundary", () => {
    expect(allDayEndFor("2026-08-31")).toBe("2026-09-01");
    expect(validateWhen(allDay("2026-08-31", "2026-09-01")).ok).toBe(true);
  });

  it("crosses a leap day", () => {
    expect(allDayEndFor("2028-02-28")).toBe("2028-02-29");
    expect(allDayEndFor("2028-02-29")).toBe("2028-03-01");
  });

  it("rejects a timestamp on the all-day arm", () => {
    const r = validateWhen({
      allDay: true,
      start: "2026-08-07T00:00:00Z",
      end: "2026-08-08",
    } as unknown as EventWhen);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("MalformedInstant");
  });
});

describe("makeEvent", () => {
  it("defaults the origin to local", () => {
    expect(build(timed()).origin).toEqual(localOrigin());
  });

  it("trims the title", () => {
    expect(build(timed(), { title: "  Standup  " }).title).toBe("Standup");
  });

  it("rejects a blank title", () => {
    const r = makeEvent({
      id: asEventId("evt_1"),
      calendarId: calendar,
      ownerId: owner,
      title: "   ",
      when: timed(),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidTitle");
  });

  it("propagates an interval failure rather than constructing", () => {
    const r = makeEvent({
      id: asEventId("evt_1"),
      calendarId: calendar,
      ownerId: owner,
      title: "Standup",
      when: timed("2026-08-07T10:00:00Z", "2026-08-07T09:00:00Z"),
    });
    expect(r.ok).toBe(false);
  });

  it("omits an empty description rather than storing one", () => {
    expect(build(timed(), { description: "" }).description).toBeUndefined();
  });

  it("narrows on allDay", () => {
    const banner = build(allDay());
    expect(isAllDay(banner)).toBe(true);
    expect(isTimed(banner)).toBe(false);
    expect(isTimed(build(timed()))).toBe(true);
  });
});

describe("applyPatch", () => {
  it("moves the interval as a unit", () => {
    const r = applyPatch(build(timed()), {
      when: timed("2026-08-07T11:00:00+01:00", "2026-08-07T12:00:00+01:00"),
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.start).toBe("2026-08-07T11:00:00+01:00");
  });

  it("converts a timed event to all-day", () => {
    const r = applyPatch(build(timed()), { when: allDay() });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.allDay).toBe(true);
      expect(r.value.end).toBe("2026-08-08");
    }
  });

  it("rejects a patch that would invert the interval", () => {
    const r = applyPatch(build(timed()), {
      when: timed("2026-08-07T12:00:00Z", "2026-08-07T11:00:00Z"),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidInterval");
  });

  it("rejects a blank title", () => {
    const r = applyPatch(build(timed()), { title: "  " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("InvalidTitle");
  });

  it("clears a description with null", () => {
    const withDesc = build(timed(), { description: "notes" });
    const r = applyPatch(withDesc, { description: null });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.description).toBeUndefined();
  });

  it("leaves untouched fields alone", () => {
    const e = build(timed(), { description: "notes", color: "rose" });
    const r = applyPatch(e, { title: "Renamed" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.description).toBe("notes");
      expect(r.value.color).toBe("rose");
      expect(r.value.start).toBe(e.start);
    }
  });

  it("does not mutate the input", () => {
    const e = build(timed());
    applyPatch(e, { title: "Renamed" });
    expect(e.title).toBe("Standup");
  });

  it("keeps the owner even if a caller tries to move it", () => {
    const r = applyPatch(build(timed()), {
      ownerId: other,
    } as never);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.ownerId).toBe(owner);
  });
});

describe("synced events are editable (milestone 4); only calendar moves refuse", () => {
  const mirrored = build(timed(), { origin: synced });

  it("accepts edits and deletes", () => {
    const r = applyPatch(mirrored, { title: "Renamed" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.origin).toEqual(synced);
    expect(assertDeletable(mirrored).ok).toBe(true);
  });

  it("refuses moving a synced event to a different calendar", () => {
    const r = applyPatch(mirrored, { calendarId: asCalendarId("cal_other") });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("SyncedEventMoveUnsupported");
  });

  it("a same-calendar `calendarId` in the patch is not a move", () => {
    expect(applyPatch(mirrored, { calendarId: mirrored.calendarId }).ok).toBe(
      true,
    );
    expect(
      assertCalendarMoveAllowed(mirrored, mirrored.calendarId).ok,
    ).toBe(true);
  });

  it("local events move freely", () => {
    expect(
      assertCalendarMoveAllowed(build(timed()), asCalendarId("cal_other")).ok,
    ).toBe(true);
  });
});

describe("assertOwnsEvent", () => {
  it("accepts the owner", () => {
    expect(assertOwnsEvent(build(timed()), owner).ok).toBe(true);
  });

  it("reports a stranger's event as not found, never as forbidden", () => {
    const r = assertOwnsEvent(build(timed()), other);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.type).toBe("EventNotFound");
  });
});

describe("eventInterval / overlapsRange", () => {
  const range = (start: string, end: string) => ({
    start: parseInstant(start),
    end: parseInstant(end),
  });

  it("anchors an all-day event at UTC midnight, end exclusive", () => {
    const i = eventInterval(build(allDay("2026-08-07", "2026-08-08")));
    expect(i.start.toISOString()).toBe("2026-08-07T00:00:00.000Z");
    expect(i.end.toISOString()).toBe("2026-08-08T00:00:00.000Z");
  });

  it("includes an event that straddles the range start", () => {
    const e = build(timed("2026-08-07T08:00:00Z", "2026-08-07T10:00:00Z"));
    expect(
      overlapsRange(e, range("2026-08-07T09:00:00Z", "2026-08-07T11:00:00Z")),
    ).toBe(true);
  });

  it("excludes an event ending exactly at the range start", () => {
    const e = build(timed("2026-08-07T08:00:00Z", "2026-08-07T09:00:00Z"));
    expect(
      overlapsRange(e, range("2026-08-07T09:00:00Z", "2026-08-07T11:00:00Z")),
    ).toBe(false);
  });

  it("excludes an event starting exactly at the range end", () => {
    const e = build(timed("2026-08-07T11:00:00Z", "2026-08-07T12:00:00Z"));
    expect(
      overlapsRange(e, range("2026-08-07T09:00:00Z", "2026-08-07T11:00:00Z")),
    ).toBe(false);
  });

  it("excludes a one-day banner from the following day's range", () => {
    const e = build(allDay("2026-08-07", "2026-08-08"));
    expect(overlapsRange(e, range("2026-08-08", "2026-08-09"))).toBe(false);
    expect(overlapsRange(e, range("2026-08-07", "2026-08-08"))).toBe(true);
  });

  it("includes a cross-midnight event in both days", () => {
    const e = build(timed("2026-08-07T23:30:00Z", "2026-08-08T00:30:00Z"));
    expect(overlapsRange(e, range("2026-08-07", "2026-08-08"))).toBe(true);
    expect(overlapsRange(e, range("2026-08-08", "2026-08-09"))).toBe(true);
  });

  it("includes an event wholly containing the range", () => {
    const e = build(timed("2026-08-01T00:00:00Z", "2026-09-01T00:00:00Z"));
    expect(overlapsRange(e, range("2026-08-07", "2026-08-08"))).toBe(true);
  });
});
