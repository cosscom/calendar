import { describe, expect, it } from "vitest";
import {
  continuesAfter,
  continuesBefore,
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  instantPlus,
  resolveView,
  wallMinutesBetween,
  type CalEvent,
} from "./calendar-types";
import { projectEvents } from "./projection";
import {
  isOccurrenceKey,
  masterIdOf,
  occurrenceKey,
  segmentIndexOf,
} from "./recurrence";

/** Transition days across the world's zones; at least one bites wherever CI runs. */
const DST_DAYS: [number, number, number][] = [
  [2026, 3, 8], // US spring forward
  [2026, 3, 29], // EU spring forward
  [2026, 4, 5], // AU / Chile
  [2026, 10, 4], // AU spring forward
  [2026, 10, 25], // EU fall back
  [2026, 11, 1], // US fall back
];

/** Mon 9 Feb 2026 → Sun 15 Feb 2026. Local-time dates, so any TZ passes. */
const WEEK = resolveView("week", 1, new Date(2026, 1, 11));
/** Same week, rendered Sunday-first: Sun 8 → Sat 14. */
const SUN_WEEK = resolveView("week", 0, new Date(2026, 1, 11));

const timed = (
  col: number,
  startMin: number,
  endMin: number,
  patch: Partial<CalEvent> = {},
): CalEvent =>
  ({
    id: `t-${col}-${startMin}`,
    title: "T",
    color: "blue",
    start: instantAt(WEEK, col, startMin),
    end: instantAt(WEEK, col, endMin),
    ...patch,
  }) as CalEvent;

/** An all-day event over columns `from`…`to` INCLUSIVE, of the Monday week. */
const span = (from: number, to: number, patch: Partial<CalEvent> = {}): CalEvent =>
  ({
    id: `a-${from}-${to}`,
    title: "A",
    color: "rose",
    allDay: true,
    start: dateOnlyAt(WEEK, from),
    end: dateOnlyAfter(WEEK, to),
    ...patch,
  }) as CalEvent;

describe("projectEvents — colour", () => {
  /* `CalEvent.color` is optional (absent = "take my calendar's"), but
     `PlacedEvent.color` is what gets drawn and is required. The registry is
     read by the caller, so all the projection owes is a defined colour — an
     `undefined` here would reach `EVENT_COLORS[...]` and paint nothing. */
  it("gives an uncoloured timed event the default colour", () => {
    const p = projectEvents([timed(2, 9 * 60, 10 * 60, { color: undefined })], WEEK);
    expect(p.timed[0].color).toBe("blue");
  });

  it("gives an uncoloured all-day event the default colour", () => {
    const p = projectEvents([span(1, 2, { color: undefined })], WEEK);
    expect(p.allDay[0].color).toBe("blue");
  });

  it("leaves an event's own colour alone", () => {
    const p = projectEvents([timed(2, 9 * 60, 10 * 60, { color: "amber" })], WEEK);
    expect(p.timed[0].color).toBe("amber");
  });
});

describe("projectEvents — timed", () => {
  it("places an event in the column holding its start date", () => {
    const p = projectEvents([timed(2, 9 * 60, 10 * 60)], WEEK);
    expect(p.timed).toHaveLength(1);
    expect(p.all).toHaveLength(1);
    expect(p.allDay).toHaveLength(0);
    expect(p.timed[0]).toMatchObject({
      dayIndex: 2,
      endDayIndex: 2,
      startMin: 540,
      endMin: 600,
      allDay: false,
      segment: { i: 0, n: 1 },
    });
  });

  it("keeps the store event as `source`, untouched", () => {
    const e = timed(0, 540, 600);
    const p = projectEvents([e], WEEK);
    expect(p.timed[0].source).toBe(e);
  });

  it("re-columns for the view, not for a canonical weekday", () => {
    // The same Monday event is column 0 of a Monday week and column 1 of a
    // Sunday week. Nothing about the event changes.
    const e = timed(0, 540, 600);
    expect(projectEvents([e], WEEK).timed[0].dayIndex).toBe(0);
    expect(projectEvents([e], SUN_WEEK).timed[0].dayIndex).toBe(1);
  });

  it("drops events outside the visible range, in both directions", () => {
    const before = resolveView("week", 1, new Date(2026, 1, 4));
    const after = resolveView("week", 1, new Date(2026, 1, 18));
    const e = timed(3, 540, 600);
    expect(projectEvents([e], before).all).toHaveLength(0);
    expect(projectEvents([e], after).all).toHaveLength(0);
    expect(projectEvents([e], WEEK).all).toHaveLength(1);
  });

  it("drops events whose instants don't parse", () => {
    const junk = {
      id: "j", title: "J", color: "blue", start: "nope", end: "also nope",
    } as CalEvent;
    expect(projectEvents([junk], WEEK).all).toHaveLength(0);
  });

  it("splits a cross-midnight event into one placement per day", () => {
    const e = {
      id: "night", title: "Night", color: "blue",
      start: instantAt(WEEK, 2, 23 * 60),
      end: instantAt(WEEK, 2, 1440 + 90), // 01:30 the next day
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed).toHaveLength(2);
    expect(p.timed[0]).toMatchObject({
      id: "night@0",
      dayIndex: 2,
      endDayIndex: 2,
      startMin: 23 * 60,
      endMin: 1440,
      segment: { i: 0, n: 2 },
    });
    expect(p.timed[1]).toMatchObject({
      id: "night@1",
      dayIndex: 3,
      endDayIndex: 3,
      startMin: 0,
      endMin: 90,
      segment: { i: 1, n: 2 },
    });
    // every segment still points at the ONE store event
    expect(p.timed.map((s) => s.source)).toEqual([e, e]);
    expect(p.timed.map((s) => masterIdOf(s.id))).toEqual(["night", "night"]);
  });

  it("splits a multi-day timed event across every column it touches", () => {
    const e = {
      id: "long", title: "Long", color: "blue",
      start: instantAt(WEEK, 0, 10 * 60),
      end: instantAt(WEEK, 3, 10 * 60),
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed.map((s) => [s.dayIndex, s.startMin, s.endMin])).toEqual([
      [0, 600, 1440],
      [1, 0, 1440],
      [2, 0, 1440],
      [3, 0, 600],
    ]);
    expect(p.timed.every((s) => s.segment.n === 4)).toBe(true);
    expect(p.timed.map((s) => s.segment.i)).toEqual([0, 1, 2, 3]);
  });

  it("does not split an event ending exactly at midnight", () => {
    const e = {
      id: "eve", title: "Eve", color: "blue",
      start: instantAt(WEEK, 2, 22 * 60),
      end: instantAt(WEEK, 2, 1440),
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed).toHaveLength(1);
    // an unsplit placement keeps its id BYTE FOR BYTE — no `@0` suffix
    expect(p.timed[0].id).toBe("eve");
    expect(p.timed[0].segment).toEqual({ i: 0, n: 1 });
  });

  it("never produces an end before its start", () => {
    const e = {
      id: "back", title: "Back", color: "blue",
      start: instantAt(WEEK, 1, 10 * 60),
      end: instantAt(WEEK, 1, 9 * 60),
    } as CalEvent;
    expect(projectEvents([e], WEEK).timed[0].endMin).toBe(10 * 60);
  });

  it("returns a stable-shaped split: timed + allDay partition all", () => {
    const p = projectEvents([timed(0, 540, 600), span(2, 3)], WEEK);
    expect(p.all).toHaveLength(2);
    expect(p.timed).toHaveLength(1);
    expect(p.allDay).toHaveLength(1);
    expect([...p.timed, ...p.allDay].map((e) => e.id).sort()).toEqual(
      p.all.map((e) => e.id).sort(),
    );
  });
});

describe("projectEvents — all-day, the exclusive-end conversion", () => {
  it("turns an exclusive end into an INCLUSIVE endDayIndex", () => {
    // Wed → Thu inclusive is stored as end = Friday.
    const p = projectEvents([span(2, 3)], WEEK);
    expect(p.allDay[0]).toMatchObject({
      dayIndex: 2,
      endDayIndex: 3,
      allDay: true,
      startMin: 0,
      endMin: 0,
    });
  });

  it("a one-day event occupies exactly one column", () => {
    for (let col = 0; col < WEEK.dayCount; col++) {
      const p = projectEvents([span(col, col)], WEEK);
      expect(p.allDay[0].dayIndex).toBe(col);
      expect(p.allDay[0].endDayIndex).toBe(col);
    }
  });

  it("round-trips every inclusive span in the week", () => {
    // The +1 / -1 pair, end to end: commit with `dateOnlyAfter(to)`, project
    // back, get `to`. This is the off-by-one that makes chips a day too long.
    for (let from = 0; from < WEEK.dayCount; from++) {
      for (let to = from; to < WEEK.dayCount; to++) {
        const p = projectEvents([span(from, to)], WEEK);
        expect([p.allDay[0].dayIndex, p.allDay[0].endDayIndex]).toEqual([
          from,
          to,
        ]);
      }
    }
  });

  it("clips a span that starts before the view", () => {
    const e = { ...span(0, 2), start: "2026-02-06" } as CalEvent; // Fri before
    const p = projectEvents([e], WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 0, endDayIndex: 2 });
  });

  it("clips a span that ends after the view", () => {
    const e = { ...span(5, 6), end: "2026-02-20" } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 5, endDayIndex: 6 });
  });

  it("clips a span that swallows the whole view", () => {
    const e = {
      ...span(0, 6), start: "2026-01-01", end: "2027-01-01",
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 0, endDayIndex: 6 });
  });

  it("drops a span that ends exactly where the view begins", () => {
    // Exclusive end on Monday means the event's last day is Sunday — the
    // day BEFORE column 0. An inclusive reading would wrongly show a chip.
    const e = { ...span(0, 0), start: "2026-02-07", end: "2026-02-09" } as CalEvent;
    expect(projectEvents([e], WEEK).all).toHaveLength(0);
  });

  it("shows a span whose last day is the view's first column", () => {
    const e = { ...span(0, 0), start: "2026-02-07", end: "2026-02-10" } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 0, endDayIndex: 0 });
  });

  it("drops a span that starts after the view ends", () => {
    const e = { ...span(0, 0), start: "2026-02-16", end: "2026-02-17" } as CalEvent;
    expect(projectEvents([e], WEEK).all).toHaveLength(0);
  });

  it("repairs a backwards or equal end into a single day", () => {
    for (const end of ["2026-02-11", "2026-02-09"]) {
      const e = { ...span(2, 2), start: "2026-02-11", end } as CalEvent;
      const p = projectEvents([e], WEEK);
      expect(p.allDay[0]).toMatchObject({ dayIndex: 2, endDayIndex: 2 });
    }
  });

  it("re-columns a span for a Sunday-start week", () => {
    // Mon–Tue in a Sunday-first week is columns 1–2, not 0–1.
    const p = projectEvents([span(0, 1)], SUN_WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 1, endDayIndex: 2 });
  });

  it("clips to a narrow n-day view", () => {
    const three = resolveView(3, 1, new Date(2026, 1, 11)); // Wed/Thu/Fri
    const p = projectEvents([span(0, 6)], three); // Mon → Sun
    expect(p.allDay[0]).toMatchObject({ dayIndex: 0, endDayIndex: 2 });
  });

  it("clips to a single-day view", () => {
    const day = resolveView("day", 1, new Date(2026, 1, 11));
    expect(projectEvents([span(0, 6)], day).allDay[0]).toMatchObject({
      dayIndex: 0,
      endDayIndex: 0,
    });
    expect(projectEvents([span(0, 1)], day).all).toHaveLength(0);
  });
});

describe("projectEvents — DST", () => {
  const DST_DAYS: [number, number, number][] = [
    [2026, 3, 8],
    [2026, 3, 29],
    [2026, 4, 5],
    [2026, 10, 4],
    [2026, 10, 25],
    [2026, 11, 1],
  ];

  it("places an event on the transition day at its own wall-clock time", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("week", 1, new Date(y, m - 1, d));
      const col = v.days.findIndex((day) => day.getDate() === d);
      const e = {
        id: "dst", title: "DST", color: "blue",
        start: instantAt(v, col, 9 * 60),
        end: instantAt(v, col, 10 * 60),
      } as CalEvent;
      const p = projectEvents([e], v);
      expect(p.timed[0]).toMatchObject({
        dayIndex: col,
        startMin: 9 * 60,
        endMin: 10 * 60,
      });
    }
  });

  it("an all-day event on a transition day is still one column wide", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("week", 1, new Date(y, m - 1, d));
      const col = v.days.findIndex((day) => day.getDate() === d);
      const e = {
        id: "ooo", title: "OOO", color: "rose", allDay: true,
        start: dateOnlyAt(v, col),
        end: dateOnlyAfter(v, col),
      } as CalEvent;
      const p = projectEvents([e], v);
      expect(p.allDay[0]).toMatchObject({ dayIndex: col, endDayIndex: col });
    }
  });
});

/* ────────────────────────────────────────────────────────────────────
   Clipped day range — `dayStartHour`/`dayEndHour` reach the projection as
   `{ dayStartMin, dayEndMin }`. The rule: an event with no overlap at all
   is DROPPED, a partial overlap is CLAMPED, and absolute minutes never
   become window-relative here (that conversion is `minutesToPx`'s job).
   ──────────────────────────────────────────────────────────────────── */

describe("projectEvents — clipped day range", () => {
  const WINDOW = { dayStartMin: 7 * 60, dayEndMin: 20 * 60 };

  it("places an event wholly inside the window untouched", () => {
    const p = projectEvents([timed(0, 9 * 60, 10 * 60)], WEEK, WINDOW);
    expect(p.timed).toHaveLength(1);
    // still absolute minutes from MIDNIGHT, not from the window start
    expect(p.timed[0]).toMatchObject({ startMin: 540, endMin: 600 });
  });

  it("drops an event that ends before the window opens", () => {
    const p = projectEvents([timed(0, 5 * 60, 6 * 60)], WEEK, WINDOW);
    expect(p.timed).toHaveLength(0);
  });

  it("drops an event that starts after the window closes", () => {
    const p = projectEvents([timed(0, 21 * 60, 22 * 60)], WEEK, WINDOW);
    expect(p.timed).toHaveLength(0);
  });

  it("clamps an event that straddles the opening edge", () => {
    const p = projectEvents([timed(0, 6 * 60, 8 * 60)], WEEK, WINDOW);
    expect(p.timed[0]).toMatchObject({ startMin: 7 * 60, endMin: 8 * 60 });
  });

  it("clamps an event that straddles the closing edge", () => {
    const p = projectEvents([timed(0, 19 * 60, 23 * 60)], WEEK, WINDOW);
    expect(p.timed[0]).toMatchObject({ startMin: 19 * 60, endMin: 20 * 60 });
  });

  it("keeps an event that spans the whole window as the whole window", () => {
    const p = projectEvents([timed(0, 60, 23 * 60)], WEEK, WINDOW);
    expect(p.timed[0]).toMatchObject({ startMin: 7 * 60, endMin: 20 * 60 });
  });

  it("keeps all-day events, which the window has nothing to say about", () => {
    const p = projectEvents([span(1, 2)], WEEK, WINDOW);
    expect(p.allDay).toHaveLength(1);
  });

  it("defaults to the whole day, matching every pre-config caller", () => {
    const events = [timed(0, 0, 60), timed(0, 23 * 60, 24 * 60)];
    expect(projectEvents(events, WEEK).timed).toHaveLength(2);
    expect(
      projectEvents(events, WEEK, { dayStartMin: 0, dayEndMin: 1440 }).timed,
    ).toHaveLength(2);
  });
});

/* ────────────────────────────────────────────────────────────────────
   Recurrence (PLAN.md 11b).

   The projection places INSTANCES. The identity rule is the load-bearing
   part: a placement is an instance — and carries the compound
   `${masterId}#${occurrenceStart}` id — if and only if its source event
   has an `rrule`. Everything else keeps its bare id, byte for byte,
   because the registry, the React keys, `data-cal-event`, the FLIP
   snapshot and the overlap layout map are all keyed by that string.
   ──────────────────────────────────────────────────────────────────── */

describe("projectEvents — recurrence", () => {
  const weekly = (rrule: string, patch: Partial<CalEvent> = {}): CalEvent =>
    ({
      id: "m1",
      title: "Standup",
      color: "blue",
      rrule,
      start: instantAt(WEEK, 0, 9 * 60),
      end: instantAt(WEEK, 0, 9 * 60 + 30),
      ...patch,
    }) as CalEvent;

  it("places one block per occurrence, not one per event", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK);
    expect(p.timed).toHaveLength(7);
    expect(p.timed.map((e) => e.dayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const e of p.timed) expect(e).toMatchObject({ startMin: 540, endMin: 570 });
  });

  it("gives every instance a UNIQUE id — the registry can't hold collisions", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK);
    const ids = p.timed.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe(occurrenceKey("m1", p.timed[0].occurrence!.start));
    for (const id of ids) expect(masterIdOf(id)).toBe("m1");
  });

  it("keeps the MASTER as `source` — that's what the store is keyed by", () => {
    const master = weekly("FREQ=DAILY");
    const p = projectEvents([master], WEEK);
    for (const e of p.timed) {
      expect(e.source).toBe(master);
      expect(masterIdOf(e.id)).toBe(e.source.id);
    }
  });

  it("carries the ordinal, so the panel can say '3 of the series'", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK);
    expect(p.timed.map((e) => e.occurrence?.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(p.timed.map((e) => e.occurrence?.isFirst)).toEqual([
      true, false, false, false, false, false, false,
    ]);
  });

  it("leaves a NON-recurring event's identity untouched", () => {
    const plain = timed(2, 9 * 60, 10 * 60);
    const p = projectEvents([plain], WEEK);
    expect(p.timed[0].id).toBe(plain.id);
    expect(p.timed[0].occurrence).toBeUndefined();
    expect(isOccurrenceKey(p.timed[0].id)).toBe(false);
  });

  it("honours BYDAY — a weekday series has no weekend blocks", () => {
    const p = projectEvents([weekly("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")], WEEK);
    expect(p.timed.map((e) => e.dayIndex)).toEqual([0, 1, 2, 3, 4]);
  });

  it("honours COUNT and UNTIL inside a single view", () => {
    expect(projectEvents([weekly("FREQ=DAILY;COUNT=3")], WEEK).timed).toHaveLength(3);
  });

  it("skips an excluded occurrence", () => {
    const master = weekly("FREQ=DAILY", {
      exdates: [instantAt(WEEK, 2, 9 * 60)],
    } as Partial<CalEvent>);
    const p = projectEvents([master], WEEK);
    expect(p.timed.map((e) => e.dayIndex)).toEqual([0, 1, 3, 4, 5, 6]);
  });

  it("expands an all-day series into the lane", () => {
    const master = {
      id: "ooo",
      title: "OOO",
      color: "rose",
      allDay: true,
      rrule: "FREQ=DAILY;INTERVAL=3",
      start: dateOnlyAt(WEEK, 0),
      end: dateOnlyAfter(WEEK, 1),
    } as CalEvent;
    const p = projectEvents([master], WEEK);
    expect(p.allDay.map((e) => [e.dayIndex, e.endDayIndex])).toEqual([
      [0, 1],
      [3, 4],
      [6, 6], // the last one runs past the view and clips to it
    ]);
    expect(new Set(p.allDay.map((e) => e.id)).size).toBe(3);
  });

  it("shows an instance that STARTED before the view but overlaps it", () => {
    // The reason the expansion window is a day wider than the view at both
    // ends: a two-day span beginning on the Sunday before must still draw.
    const master = {
      id: "ooo",
      title: "OOO",
      color: "rose",
      allDay: true,
      rrule: "FREQ=WEEKLY;BYDAY=SU",
      start: dateOnlyAt(SUN_WEEK, 0),
      end: dateOnlyAfter(SUN_WEEK, 1),
    } as CalEvent;
    const p = projectEvents([master], WEEK);
    expect(p.allDay[0]).toMatchObject({ dayIndex: 0, endDayIndex: 0 });
  });

  it("places an unexpandable rule exactly once — no invented series", () => {
    const p = projectEvents([weekly("FREQ=YEARLY;BYWEEKNO=32")], WEEK);
    expect(p.timed).toHaveLength(1);
    expect(p.timed[0].dayIndex).toBe(0);
  });

  it("`expand: false` places every master once — the pre-11b behaviour", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK, { expand: false });
    expect(p.timed).toHaveLength(1);
    expect(p.timed[0].id).toBe("m1");
    expect(p.timed[0].occurrence).toBeUndefined();
  });

  it("uses a host-supplied engine when one is passed", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK, {
      expand: () => ({
        occurrences: [
          {
            start: instantAt(WEEK, 4, 15 * 60),
            end: instantAt(WEEK, 4, 16 * 60),
            index: 7,
            isFirst: false,
          },
        ],
        truncated: true,
      }),
    });
    expect(p.timed).toHaveLength(1);
    expect(p.timed[0]).toMatchObject({ dayIndex: 4, startMin: 900, endMin: 960 });
    expect(p.timed[0].truncated).toBe(true);
  });

  it("still clips instances to a configured day window", () => {
    const p = projectEvents([weekly("FREQ=DAILY")], WEEK, {
      dayStartMin: 10 * 60,
      dayEndMin: 20 * 60,
    });
    expect(p.timed).toHaveLength(0); // 9:00 is before the window, every day
  });
});

/* ────────────────────────────────────────────────────────────────────
   Cross-midnight splitting (PLAN.md "What's actually left", item 5).

   The rules under test, in one place:

    - one placement per calendar day the event's WALL-CLOCK span touches
    - each clipped to its own day, `segment: { i, n }` filled in
    - `n` counts the EVENT's days, not the visible ones, so ids don't
      change as the view scrolls and `continuesBefore/After` mean what
      they say
    - the segment suffix composes with the occurrence suffix, and
      `masterIdOf` still gets back to the store id through both
   ──────────────────────────────────────────────────────────────────── */

describe("projectEvents — cross-midnight splitting", () => {
  /** An event from `col` at `startMin` running `minutes` past that. */
  const night = (col: number, startMin: number, minutes: number, id = "n"): CalEvent =>
    ({
      id,
      title: "Night",
      color: "blue",
      start: instantAt(WEEK, col, startMin),
      end: instantPlus(instantAt(WEEK, col, startMin), minutes),
    }) as CalEvent;

  it("squares the seam off: the first segment continues, the last doesn't", () => {
    const p = projectEvents([night(2, 23 * 60, 150)], WEEK);
    expect(p.timed.map((s) => [continuesBefore(s), continuesAfter(s)])).toEqual([
      [false, true],
      [true, false],
    ]);
  });

  it("marks every middle segment as continuing on BOTH edges", () => {
    const p = projectEvents([night(0, 10 * 60, 3 * 1440)], WEEK);
    expect(p.timed).toHaveLength(4);
    expect(p.timed.map((s) => [continuesBefore(s), continuesAfter(s)])).toEqual([
      [false, true],
      [true, true],
      [true, true],
      [true, false],
    ]);
  });

  it("draws the tail of an event that STARTED before the view", () => {
    // Sunday 23:00 → Monday 01:00, viewed in the Monday-first week. Segment 0
    // is off the left edge; segment 1 is column 0 and must still be drawn.
    const e = {
      id: "before",
      title: "Before",
      color: "blue",
      start: instantAt(SUN_WEEK, 0, 23 * 60),
      end: instantAt(SUN_WEEK, 1, 60),
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed).toHaveLength(1);
    expect(p.timed[0]).toMatchObject({
      id: "before@1",
      dayIndex: 0,
      startMin: 0,
      endMin: 60,
      segment: { i: 1, n: 2 },
    });
    // …and it knows it is a continuation, so its top edge is squared off
    expect(continuesBefore(p.timed[0])).toBe(true);
  });

  it("draws the head of an event that runs off the RIGHT edge", () => {
    const p = projectEvents([night(6, 23 * 60, 120)], WEEK);
    expect(p.timed).toHaveLength(1);
    expect(p.timed[0]).toMatchObject({
      id: "n@0",
      dayIndex: 6,
      startMin: 23 * 60,
      endMin: 1440,
      // `n` is the EVENT's day count, not the visible one — which is what
      // keeps this id the same string when the view scrolls a day right
      segment: { i: 0, n: 2 },
    });
    expect(continuesAfter(p.timed[0])).toBe(true);
  });

  it("keeps segment ids stable as the view scrolls across the event", () => {
    const e = night(6, 23 * 60, 120);
    const next = resolveView("week", 1, new Date(2026, 1, 18));
    const here = projectEvents([e], WEEK).timed;
    const there = projectEvents([e], next).timed;
    expect(here.map((s) => s.id)).toEqual(["n@0"]);
    expect(there.map((s) => s.id)).toEqual(["n@1"]);
    // the same event, the same two segments, seen from either side
    expect(here[0].segment).toEqual({ i: 0, n: 2 });
    expect(there[0].segment).toEqual({ i: 1, n: 2 });
  });

  it("drops an event that is entirely off the left edge", () => {
    const before = resolveView("week", 1, new Date(2026, 1, 4));
    expect(projectEvents([night(0, 23 * 60, 120)], before).all).toHaveLength(0);
  });

  it("gives every segment a distinct id that resolves back to the store id", () => {
    const p = projectEvents([night(0, 10 * 60, 3 * 1440)], WEEK);
    const ids = p.timed.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(masterIdOf(id)).toBe("n");
    // …and each one is still recognisable as a segment
    expect(p.timed.map((s) => segmentIndexOf(s.id))).toEqual([0, 1, 2, 3]);
  });

  it("leaves all-day events alone — the lane already spans columns", () => {
    const p = projectEvents([span(1, 3)], WEEK);
    expect(p.allDay).toHaveLength(1);
    expect(p.allDay[0]).toMatchObject({
      dayIndex: 1,
      endDayIndex: 3,
      segment: { i: 0, n: 1 },
    });
    expect(p.allDay[0].id).toBe("a-1-3");
  });

  it("clips each segment to a configured day window independently", () => {
    // 22:00 → 09:00, with the grid showing 07:00–20:00 only
    const p = projectEvents([night(2, 22 * 60, 11 * 60)], WEEK, {
      dayStartMin: 7 * 60,
      dayEndMin: 20 * 60,
    });
    // the evening half starts after the window closes and is dropped; the
    // morning half is clipped at its leading edge
    expect(p.timed.map((s) => [s.dayIndex, s.startMin, s.endMin])).toEqual([
      [3, 7 * 60, 9 * 60],
    ]);
    expect(p.timed[0].segment).toEqual({ i: 1, n: 2 });
  });

  it("splits a RECURRING instance too — a compound id on both axes", () => {
    const master = {
      id: "m1",
      title: "Night shift",
      color: "blue",
      rrule: "FREQ=DAILY;COUNT=2",
      start: instantAt(WEEK, 0, 23 * 60),
      end: instantAt(WEEK, 1, 60),
    } as CalEvent;
    const p = projectEvents([master], WEEK);
    // two occurrences × two segments each
    expect(p.timed).toHaveLength(4);
    expect(p.timed.map((s) => [s.dayIndex, s.startMin, s.endMin])).toEqual([
      [0, 1380, 1440],
      [1, 0, 60],
      [1, 1380, 1440],
      [2, 0, 60],
    ]);
    const ids = p.timed.map((s) => s.id);
    expect(new Set(ids).size).toBe(4);
    // the two suffixes compose, occurrence first then segment…
    expect(ids[0]).toBe(`${occurrenceKey("m1", master.start)}@0`);
    expect(ids[1]).toBe(`${occurrenceKey("m1", master.start)}@1`);
    // …and both come off cleanly, in either order of question
    for (const id of ids) {
      expect(masterIdOf(id)).toBe("m1");
      expect(isOccurrenceKey(id)).toBe(true);
    }
    expect(p.timed.map((s) => s.occurrence?.index)).toEqual([0, 0, 1, 1]);
    // every segment points at the ONE master, which is what the store knows
    for (const s of p.timed) expect(s.source).toBe(master);
  });

  it("survives a 23- and a 25-hour night with the wall clock intact", () => {
    for (const [y, m, d] of DST_DAYS) {
      // a two-day view whose FIRST day is the transition day
      const v = resolveView(2, 1, new Date(y, m - 1, d));
      const start = instantAt(v, 0, 22 * 60);
      const end = instantAt(v, 1, 90);
      const e = { id: "dst", title: "DST", color: "blue", start, end } as CalEvent;
      const p = projectEvents([e], v);
      const where = `${y}-${m}-${d}`;
      // still exactly two calendar days, whatever the night's real length
      expect([p.timed.length, where]).toEqual([2, where]);
      expect([p.timed.map((s) => s.dayIndex), where]).toEqual([[0, 1], where]);
      // the seam is midnight on BOTH sides — a 23-hour day does not end at
      // 23:00, it is still 1440 wall-clock minutes wide on the grid
      expect([p.timed[0].endMin, where]).toEqual([1440, where]);
      expect([p.timed[1].startMin, where]).toEqual([0, where]);
      // and the two segments together are the event's own wall-clock length
      const drawn =
        p.timed[0].endMin -
        p.timed[0].startMin +
        (p.timed[1].endMin - p.timed[1].startMin);
      expect([drawn, where]).toEqual([wallMinutesBetween(start, end), where]);
    }
  });
});
