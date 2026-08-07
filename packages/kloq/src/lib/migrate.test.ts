import { describe, expect, it } from "vitest";
import {
  parseInstant,
  resolveView,
  wallMinutesBetween,
  type CalEvent,
} from "./calendar-types";
import { isV2Event, migrateV1, readPayload } from "./migrate";

/** Wed 11 Feb 2026 — its Monday-start week is Mon 9th → Sun 15th. */
const NOW = new Date(2026, 1, 11, 12);
const WEEK = resolveView("week", 1, NOW);

/** A v1 event, in the shape the old localStorage payload actually held. */
const v1 = (patch: Record<string, unknown> = {}) => ({
  id: "a",
  title: "A",
  color: "blue",
  dayIndex: 0,
  startMin: 9 * 60,
  endMin: 10 * 60,
  ...patch,
});

/** Local wall-clock fields of an instant, for TZ-agnostic assertions. */
const at = (instant: string) => {
  const d = new Date(parseInstant(instant));
  return {
    date: d.getDate(),
    month: d.getMonth(),
    minutes: d.getHours() * 60 + d.getMinutes(),
  };
};

describe("migrateV1 — timed events", () => {
  it("lands a canonical dayIndex on that weekday of the migration week", () => {
    const out = migrateV1([v1({ dayIndex: 2, startMin: 540, endMin: 600 })], NOW);
    expect(out).toHaveLength(1);
    expect(at(out[0].start)).toEqual({ date: 11, month: 1, minutes: 540 });
    expect(at(out[0].end)).toEqual({ date: 11, month: 1, minutes: 600 });
    expect(out[0].allDay).toBeUndefined();
  });

  it("maps all seven canonical days onto the week's seven columns", () => {
    const out = migrateV1(
      Array.from({ length: 7 }, (_, i) => v1({ id: `d${i}`, dayIndex: i })),
      NOW,
    );
    expect(out).toHaveLength(7);
    out.forEach((e, i) => {
      expect(at(e.start).date).toBe(WEEK.days[i].getDate());
    });
  });

  it("uses the week containing `now`, not a fixed one", () => {
    const later = migrateV1([v1()], new Date(2026, 5, 11)); // Thu 11 Jun
    expect(at(later[0].start)).toEqual({ date: 8, month: 5, minutes: 540 }); // Mon 8 Jun
  });

  it("emits offset-qualified instants that round-trip", () => {
    const out = migrateV1([v1()], NOW);
    expect(out[0].start).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/,
    );
    expect(wallMinutesBetween(out[0].start, out[0].end)).toBe(60);
  });

  it("preserves an end at midnight as the next day", () => {
    const out = migrateV1([v1({ startMin: 23 * 60, endMin: 1440 })], NOW);
    expect(at(out[0].start)).toMatchObject({ date: 9, minutes: 23 * 60 });
    expect(at(out[0].end)).toMatchObject({ date: 10, minutes: 0 });
  });

  it("carries every optional field through untouched", () => {
    const out = migrateV1(
      [
        v1({
          description: "d",
          location: "l",
          meetingUrl: "https://example.com",
          calendarId: "cal",
          timeZone: "Europe/London",
          busy: false,
          readOnly: true,
          attendees: [{ email: "a@b.c", name: "A", status: "accepted" }],
        }),
      ],
      NOW,
    );
    expect(out[0]).toMatchObject({
      description: "d",
      location: "l",
      meetingUrl: "https://example.com",
      calendarId: "cal",
      timeZone: "Europe/London",
      busy: false,
      readOnly: true,
      attendees: [{ email: "a@b.c", name: "A", status: "accepted" }],
    });
  });

  it("clamps an out-of-range dayIndex into the week rather than dropping it", () => {
    const out = migrateV1(
      [v1({ id: "lo", dayIndex: -3 }), v1({ id: "hi", dayIndex: 99 })],
      NOW,
    );
    expect(at(out[0].start).date).toBe(9); // Monday
    expect(at(out[1].start).date).toBe(15); // Sunday
  });

  it("keeps a backwards v1 time pair as it found it", () => {
    // Not the migration's job to repair — the projection already clamps a
    // backwards pair, and inventing a duration would be a silent edit.
    const out = migrateV1([v1({ startMin: 600, endMin: 540 })], NOW);
    expect(wallMinutesBetween(out[0].start, out[0].end)).toBe(-60);
  });
});

describe("migrateV1 — all-day spans", () => {
  it("turns an INCLUSIVE endDayIndex into an EXCLUSIVE end", () => {
    // Thu (3) → Fri (4) inclusive is Sat as the exclusive end.
    const out = migrateV1(
      [v1({ allDay: true, dayIndex: 3, endDayIndex: 4, startMin: 0, endMin: 0 })],
      NOW,
    );
    expect(out[0].allDay).toBe(true);
    expect(out[0].start).toBe("2026-02-12");
    expect(out[0].end).toBe("2026-02-14");
  });

  it("gives a single-day span an end one day later", () => {
    const out = migrateV1([v1({ allDay: true, dayIndex: 3 })], NOW);
    expect(out[0].start).toBe("2026-02-12");
    expect(out[0].end).toBe("2026-02-13");
  });

  it("treats a missing endDayIndex as the start day", () => {
    const a = migrateV1([v1({ allDay: true, dayIndex: 1 })], NOW);
    const b = migrateV1(
      [v1({ allDay: true, dayIndex: 1, endDayIndex: undefined })],
      NOW,
    );
    expect(a[0].end).toBe(b[0].end);
    expect(a[0].end).toBe("2026-02-11");
  });

  it("ignores a backwards endDayIndex, as v1's own reader did", () => {
    const out = migrateV1(
      [v1({ allDay: true, dayIndex: 4, endDayIndex: 1 })],
      NOW,
    );
    expect(out[0].start).toBe("2026-02-13");
    expect(out[0].end).toBe("2026-02-14");
  });

  it("spans the whole week without clamping the exclusive end back inside it", () => {
    // The off-by-one that would make a Mon–Sun banner end on Sunday and
    // render as six days.
    const out = migrateV1(
      [v1({ allDay: true, dayIndex: 0, endDayIndex: 6 })],
      NOW,
    );
    expect(out[0].start).toBe("2026-02-09");
    expect(out[0].end).toBe("2026-02-16"); // the Monday AFTER
  });

  it("emits date-only values, never datetimes", () => {
    const out = migrateV1([v1({ allDay: true, dayIndex: 2 })], NOW);
    expect(out[0].start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(out[0].end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("ignores the meaningless startMin/endMin an all-day v1 event carried", () => {
    // The defect the discriminated union closed: the OOO seed stored `0, 0`.
    const out = migrateV1(
      [v1({ allDay: true, dayIndex: 2, startMin: 0, endMin: 0 })],
      NOW,
    );
    expect(out[0]).not.toHaveProperty("startMin");
    expect(out[0]).not.toHaveProperty("endMin");
  });
});

describe("migrateV1 — garbage", () => {
  it("returns an empty array for anything that isn't an array", () => {
    for (const raw of [null, undefined, 42, "x", { events: [] }])
      expect(migrateV1(raw, NOW)).toEqual([]);
  });

  it("drops entries that aren't objects", () => {
    expect(migrateV1([null, 1, "x", [], undefined], NOW)).toEqual([]);
  });

  it("drops entries with no usable id", () => {
    expect(migrateV1([v1({ id: undefined }), v1({ id: "" }), v1({ id: 7 })], NOW))
      .toEqual([]);
  });

  it("drops entries with no dayIndex, or a non-finite one", () => {
    for (const dayIndex of [undefined, "0", NaN, Infinity, null])
      expect(migrateV1([v1({ dayIndex })], NOW)).toEqual([]);
  });

  it("drops timed entries missing a time", () => {
    expect(migrateV1([v1({ startMin: undefined })], NOW)).toEqual([]);
    expect(migrateV1([v1({ endMin: "600" })], NOW)).toEqual([]);
  });

  it("keeps the good entries alongside the bad ones", () => {
    const out = migrateV1([v1({ id: "ok" }), null, v1({ id: "bad", dayIndex: "x" })], NOW);
    expect(out.map((e) => e.id)).toEqual(["ok"]);
  });

  it("substitutes defaults for a missing title and an unknown colour", () => {
    const out = migrateV1([v1({ title: undefined, color: "chartreuse" })], NOW);
    expect(out[0].title).toBe("");
    expect(out[0].color).toBe("blue");
  });

  it("drops a hand-edited attendee list entry with no email", () => {
    const out = migrateV1(
      [v1({ attendees: [{ email: "a@b.c" }, { name: "no email" }, "nope"] })],
      NOW,
    );
    expect(out[0].attendees).toEqual([{ email: "a@b.c" }]);
  });

  it("drops an attendees field that isn't an array", () => {
    const out = migrateV1([v1({ attendees: "a@b.c" })], NOW);
    expect(out[0].attendees).toBeUndefined();
  });
});

describe("isV2Event", () => {
  const ok: CalEvent = {
    id: "a", title: "A", color: "blue",
    start: "2026-02-09T09:00:00Z", end: "2026-02-09T10:00:00Z",
  };

  it("accepts a well-formed timed and all-day event", () => {
    expect(isV2Event(ok)).toBe(true);
    expect(
      isV2Event({ ...ok, allDay: true, start: "2026-02-09", end: "2026-02-10" }),
    ).toBe(true);
  });

  it("rejects missing or unparseable instants", () => {
    expect(isV2Event({ ...ok, start: undefined })).toBe(false);
    expect(isV2Event({ ...ok, end: 600 })).toBe(false);
    expect(isV2Event({ ...ok, start: "tomorrow" })).toBe(false);
  });

  it("rejects an all-day event whose instants carry a time", () => {
    // The exclusive-end arithmetic assumes calendar days; a datetime here
    // would silently place the banner an hour off its own column.
    expect(isV2Event({ ...ok, allDay: true })).toBe(false);
    expect(
      isV2Event({ ...ok, allDay: true, start: "2026-02-09", end: "2026-02-10T00:00:00Z" }),
    ).toBe(false);
  });

  it("rejects a v1 event outright", () => {
    expect(isV2Event(v1())).toBe(false);
  });

  it("rejects non-objects and a missing id", () => {
    for (const raw of [null, undefined, [], "x", 1, { ...ok, id: "" }])
      expect(isV2Event(raw)).toBe(false);
  });
});

describe("readPayload", () => {
  const v2 = {
    v: 2,
    events: [
      { id: "a", title: "A", color: "blue", start: "2026-02-09T09:00:00Z", end: "2026-02-09T10:00:00Z" },
    ],
  };

  it("reads a v2 payload without migrating", () => {
    const out = readPayload(v2, NOW)!;
    expect(out.migrated).toBe(false);
    expect(out.events).toEqual(v2.events);
  });

  it("reads a bare array as v1 and reports the migration", () => {
    const out = readPayload([v1()], NOW)!;
    expect(out.migrated).toBe(true);
    expect(out.events).toHaveLength(1);
  });

  it("reads an empty v2 payload as a real empty calendar", () => {
    expect(readPayload({ v: 2, events: [] }, NOW)).toEqual({
      events: [],
      migrated: false,
    });
  });

  it("reads an empty v1 array as an empty calendar too", () => {
    expect(readPayload([], NOW)).toEqual({ events: [], migrated: true });
  });

  it("refuses a version it doesn't know", () => {
    expect(readPayload({ v: 3, events: v2.events }, NOW)).toBeNull();
    expect(readPayload({ v: "2", events: v2.events }, NOW)).toBeNull();
    expect(readPayload({ events: v2.events }, NOW)).toBeNull();
  });

  it("refuses a v2 payload whose events aren't an array", () => {
    expect(readPayload({ v: 2, events: {} }, NOW)).toBeNull();
    expect(readPayload({ v: 2 }, NOW)).toBeNull();
  });

  it("refuses anything that isn't an object or array", () => {
    for (const raw of [null, undefined, 0, "x", true])
      expect(readPayload(raw, NOW)).toBeNull();
  });

  it("filters malformed events out of an otherwise valid v2 payload", () => {
    const out = readPayload(
      { v: 2, events: [...v2.events, { id: "bad" }, null] },
      NOW,
    )!;
    expect(out.events).toHaveLength(1);
  });

  it("normalises a v2 event's title and colour", () => {
    const out = readPayload(
      { v: 2, events: [{ ...v2.events[0], title: 7, color: "chartreuse" }] },
      NOW,
    )!;
    expect(out.events[0].title).toBe("");
    expect(out.events[0].color).toBe("blue");
  });

  it("is idempotent: migrating then re-reading changes nothing", () => {
    const once = readPayload([v1(), v1({ id: "b", allDay: true })], NOW)!;
    const twice = readPayload({ v: 2, events: once.events }, NOW)!;
    expect(twice.migrated).toBe(false);
    expect(twice.events).toEqual(once.events);
  });
});

describe("readPayload — total loss is not an empty calendar", () => {
  it("keeps seeds when every v2 event fails validation", () => {
    // a payload written by a build whose shape we no longer understand
    const raw = { v: 2, events: [{ nope: 1 }, { alsoNope: 2 }] };
    expect(readPayload(raw)).toBeNull();
  });

  it("keeps seeds when a v1 payload migrates to nothing", () => {
    expect(readPayload([{ garbage: true }, { alsoGarbage: true }])).toBeNull();
  });

  it("honours a genuinely emptied calendar", () => {
    // the user deleted everything — that is real data, not corruption
    expect(readPayload({ v: 2, events: [] })).toEqual({
      events: [],
      migrated: false,
    });
  });

  it("still drops individual bad entries when some survive", () => {
    const good = {
      id: "a",
      title: "Standup",
      color: "blue",
      start: "2026-08-07T09:00:00+01:00",
      end: "2026-08-07T09:30:00+01:00",
    };
    const result = readPayload({ v: 2, events: [good, { junk: true }] });
    expect(result).not.toBeNull();
    expect(result!.events).toHaveLength(1);
    expect(result!.events[0].id).toBe("a");
  });
});
