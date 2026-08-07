import { describe, expect, it } from "vitest";
import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  resolveView,
  type CalEvent,
} from "./calendar-types";
import { projectEvents } from "./projection";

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

  it("clamps a cross-midnight event to its start day", () => {
    const e = {
      id: "night", title: "Night", color: "blue",
      start: instantAt(WEEK, 2, 23 * 60),
      end: instantAt(WEEK, 2, 1440 + 90), // 01:30 the next day
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed[0]).toMatchObject({
      dayIndex: 2,
      endDayIndex: 2, // NOT split into a second placement — see `segment`
      startMin: 23 * 60,
      endMin: 1440,
    });
    // …and the real end is still there for anyone who wants it
    expect(p.timed[0].source.end).toBe(e.end);
  });

  it("clamps a multi-day timed event too, rather than spanning columns", () => {
    const e = {
      id: "long", title: "Long", color: "blue",
      start: instantAt(WEEK, 0, 10 * 60),
      end: instantAt(WEEK, 3, 10 * 60),
    } as CalEvent;
    const p = projectEvents([e], WEEK);
    expect(p.timed[0]).toMatchObject({ dayIndex: 0, endDayIndex: 0, endMin: 1440 });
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
