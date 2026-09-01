import { describe, expect, it } from "vitest";
import { compareForDay, hiddenOn, layoutMonth } from "./month-grid";
import { asPlacementId, type CalEvent, type PlacedEvent } from "./calendar-types";

/**
 * A placement, straight in column space — these tests are about packing, so
 * they skip the projection entirely and hand `layoutMonth` what it consumes.
 */
function placed(
  id: string,
  dayIndex: number,
  opts: {
    endDayIndex?: number;
    allDay?: boolean;
    startMin?: number;
    endMin?: number;
    title?: string;
    segment?: { i: number; n: number };
  } = {},
): PlacedEvent {
  const source = {
    id,
    title: opts.title ?? id,
    color: "blue",
    start: "2026-02-11T09:00:00Z",
    end: "2026-02-11T10:00:00Z",
  } as CalEvent;
  return {
    id: asPlacementId(id),
    title: opts.title ?? id,
    color: "blue",
    allDay: opts.allDay ?? false,
    laneIndex: dayIndex,
    endLaneIndex: opts.endDayIndex ?? dayIndex,
    dayIndex,
    endDayIndex: opts.endDayIndex ?? dayIndex,
    startMin: opts.startMin ?? 540,
    endMin: opts.endMin ?? 600,
    segment: opts.segment ?? { i: 0, n: 1 },
    source,
  };
}

const MONTH = { dayCount: 42, slots: 3 };

describe("compareForDay", () => {
  it("puts all-day banners above timed events", () => {
    const list = [placed("timed", 0, { startMin: 0 }), placed("all", 0, { allDay: true })];
    expect(list.sort(compareForDay).map((e) => e.id)).toEqual(["all", "timed"]);
  });

  it("orders timed events chronologically", () => {
    const list = [
      placed("late", 0, { startMin: 900 }),
      placed("early", 0, { startMin: 540 }),
    ];
    expect(list.sort(compareForDay).map((e) => e.id)).toEqual(["early", "late"]);
  });

  it("breaks a tie on title then id, so the order can't flicker", () => {
    const a = placed("z-id", 0, { startMin: 540, title: "Alpha" });
    const b = placed("a-id", 0, { startMin: 540, title: "Beta" });
    expect([b, a].sort(compareForDay).map((e) => e.id)).toEqual(["z-id", "a-id"]);
    const c = placed("b-id", 0, { startMin: 540, title: "Same" });
    const d = placed("a-id", 0, { startMin: 540, title: "Same" });
    expect([c, d].sort(compareForDay).map((e) => e.id)).toEqual(["a-id", "b-id"]);
  });
});

describe("layoutMonth", () => {
  it("places a single event as one chip in its own cell", () => {
    const out = layoutMonth([placed("a", 5)], MONTH);
    expect(out.chips).toHaveLength(1);
    expect(out.chips[0]).toMatchObject({
      week: 0,
      startCol: 5,
      endCol: 5,
      startDay: 5,
      endDay: 5,
      slot: 0,
      continuesBefore: false,
      continuesAfter: false,
    });
    expect(out.overflow.every((n) => n === 0)).toBe(true);
  });

  it("draws a multi-day span as ONE bar, not one chip per day", () => {
    const out = layoutMonth(
      [placed("trip", 1, { endDayIndex: 4, allDay: true })],
      MONTH,
    );
    expect(out.chips).toHaveLength(1);
    expect(out.chips[0]).toMatchObject({ startDay: 1, endDay: 4, slot: 0 });
    // but it is still *on* every one of those days
    for (let d = 1; d <= 4; d++)
      expect(out.byDay[d].map((e) => e.id)).toEqual(["trip"]);
  });

  it("breaks a span at the week boundary and marks both halves", () => {
    // Fri(4) → Mon(8) crosses from row 0 into row 1
    const out = layoutMonth(
      [placed("trip", 4, { endDayIndex: 8, allDay: true })],
      MONTH,
    );
    expect(out.chips).toHaveLength(2);
    const [first, second] = out.chips.sort((a, b) => a.week - b.week);
    expect(first).toMatchObject({
      week: 0,
      startCol: 4,
      endCol: 6,
      continuesBefore: false,
      continuesAfter: true,
    });
    expect(second).toMatchObject({
      week: 1,
      startCol: 0,
      endCol: 1,
      continuesBefore: true,
      continuesAfter: false,
    });
  });

  it("stacks events on the same day into successive slots", () => {
    const out = layoutMonth(
      [placed("a", 3, { startMin: 540 }), placed("b", 3, { startMin: 600 })],
      MONTH,
    );
    expect(out.chips.map((c) => c.slot).sort()).toEqual([0, 1]);
  });

  it("gives a long span its slot before short chips crowd it out", () => {
    // packed shortest-first, the 5-day bar could not find a contiguous row
    const events = [
      placed("d0", 0),
      placed("d1", 1),
      placed("d2", 2),
      placed("span", 0, { endDayIndex: 4, allDay: true }),
    ];
    const out = layoutMonth(events, MONTH);
    const span = out.chips.find((c) => c.event.id === "span");
    expect(span).toBeDefined();
    expect(span!.slot).toBe(0);
    expect(span!.endDay).toBe(4);
  });

  it("a bar never overlaps another chip in the same slot", () => {
    const events = [
      placed("span", 0, { endDayIndex: 6, allDay: true }),
      placed("a", 2),
      placed("b", 2),
    ];
    const out = layoutMonth(events, MONTH);
    for (const c of out.chips)
      for (const o of out.chips) {
        if (c === o) continue;
        const overlapsDays = c.startDay <= o.endDay && o.startDay <= c.endDay;
        if (overlapsDays) expect(c.slot).not.toBe(o.slot);
      }
  });

  it("counts what it hid, and hidden + shown is always the day's total", () => {
    const events = Array.from({ length: 6 }, (_, i) =>
      placed(`e${i}`, 3, { startMin: 540 + i * 30 }),
    );
    const out = layoutMonth(events, MONTH);
    const shown = out.chips.filter((c) => c.startDay <= 3 && 3 <= c.endDay);
    expect(shown.length + out.overflow[3]).toBe(6);
    expect(out.overflow[3]).toBeGreaterThan(0);
  });

  it("gives up the last slot so `+N more` has somewhere to live", () => {
    const events = Array.from({ length: 6 }, (_, i) =>
      placed(`e${i}`, 3, { startMin: 540 + i * 30 }),
    );
    const out = layoutMonth(events, { dayCount: 42, slots: 3 });
    // 3 slots, 6 events: slot 2 is surrendered, so only 2 chips show
    expect(out.chips.filter((c) => c.startDay === 3)).toHaveLength(2);
    expect(out.chips.some((c) => c.slot === 2 && c.startDay === 3)).toBe(false);
    expect(out.overflow[3]).toBe(4);
  });

  it("only the last slot pays for `+N more` — a bar above it survives", () => {
    const events = [
      placed("bar", 1, { endDayIndex: 5, allDay: true }),
      placed("a", 3, { startMin: 540 }),
      placed("b", 3, { startMin: 600 }),
      placed("c", 3, { startMin: 660 }),
    ];
    const out = layoutMonth(events, { dayCount: 42, slots: 2 });
    // the bar owns slot 0 and is untouched; `a` held slot 1 and gives it up
    expect(out.chips.find((c) => c.event.id === "bar")?.slot).toBe(0);
    expect(out.chips.some((c) => c.event.id === "a")).toBe(false);
    expect(out.overflow[3]).toBe(3);
    // the bar's other days never had a problem, so they keep their chip
    for (const d of [1, 2, 4, 5]) expect(out.overflow[d]).toBe(0);
  });

  it("demotes a whole bar rather than half of one, and settles", () => {
    // day 3 overflows and the chip in its last slot is a bar running 1→5,
    // so demoting it has to bump overflow on days 1, 2, 4 and 5 as well
    const events = [
      placed("bar0", 1, { endDayIndex: 5, allDay: true }),
      placed("bar1", 1, { endDayIndex: 5, allDay: true }),
      placed("a", 3, { startMin: 540 }),
      placed("b", 3, { startMin: 600 }),
    ];
    const out = layoutMonth(events, { dayCount: 42, slots: 2 });
    const survivors = out.chips.map((c) => c.event.id);
    expect(survivors).toContain("bar0");
    // the second bar held slot 1 across the whole span; it can't half-vanish
    expect(survivors).not.toContain("bar1");
    for (const d of [1, 2, 3, 4, 5]) expect(out.overflow[d]).toBeGreaterThan(0);
    // and every day's arithmetic still balances
    for (let d = 0; d < 42; d++) {
      const shown = out.chips.filter((c) => c.startDay <= d && d <= c.endDay);
      expect(shown.length + out.overflow[d]).toBe(out.byDay[d].length);
    }
  });

  it("overflows everything when there is no room at all", () => {
    const out = layoutMonth([placed("a", 0), placed("b", 0)], {
      dayCount: 42,
      slots: 0,
    });
    expect(out.chips).toHaveLength(0);
    expect(out.overflow[0]).toBe(2);
  });

  it("clips a span that starts before or ends after the grid", () => {
    const out = layoutMonth(
      [
        placed("before", -3, { endDayIndex: 1, allDay: true }),
        placed("after", 40, { endDayIndex: 60, allDay: true }),
      ],
      MONTH,
    );
    const before = out.chips.find((c) => c.event.id === "before")!;
    expect(before.startDay).toBe(0);
    expect(before.continuesBefore).toBe(true);
    const after = out.chips.filter((c) => c.event.id === "after");
    expect(Math.max(...after.map((c) => c.endDay))).toBe(41);
    expect(after.some((c) => c.continuesAfter)).toBe(true);
  });

  it("drops an event that misses the grid entirely", () => {
    const out = layoutMonth(
      [placed("gone", -5, { endDayIndex: -2, allDay: true })],
      MONTH,
    );
    expect(out.chips).toHaveLength(0);
    expect(out.byDay.every((l) => l.length === 0)).toBe(true);
  });

  it("is stable: the same input packs the same way twice", () => {
    const events = [
      placed("b", 2, { startMin: 540 }),
      placed("a", 2, { startMin: 540 }),
      placed("span", 1, { endDayIndex: 3, allDay: true }),
    ];
    const one = layoutMonth(events, MONTH);
    const two = layoutMonth([...events].reverse(), MONTH);
    const key = (l: typeof one) =>
      l.chips
        .map((c) => `${c.event.id}@${c.startDay}-${c.endDay}#${c.slot}`)
        .sort()
        .join("|");
    expect(key(one)).toBe(key(two));
  });

  it("does not mutate the array it was given", () => {
    const events = [placed("b", 2), placed("a", 1)];
    layoutMonth(events, MONTH);
    expect(events.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("handles an empty grid", () => {
    const out = layoutMonth([placed("a", 0)], { dayCount: 0, slots: 3 });
    expect(out).toEqual({ chips: [], overflow: [], byDay: [] });
  });
});

describe("hiddenOn", () => {
  it("returns exactly the events with no chip on that day, in display order", () => {
    const events = Array.from({ length: 5 }, (_, i) =>
      placed(`e${i}`, 3, { startMin: 540 + i * 30 }),
    );
    const out = layoutMonth(events, { dayCount: 42, slots: 3 });
    const hidden = hiddenOn(out, 3);
    expect(hidden).toHaveLength(out.overflow[3]);
    const shownIds = out.chips
      .filter((c) => c.startDay <= 3 && 3 <= c.endDay)
      .map((c) => c.event.id);
    for (const e of hidden) expect(shownIds).not.toContain(e.id);
    expect(hidden.map((e) => e.startMin)).toEqual(
      [...hidden.map((e) => e.startMin)].sort((a, b) => a - b),
    );
  });

  it("is empty for a day that fits", () => {
    const out = layoutMonth([placed("a", 0)], MONTH);
    expect(hiddenOn(out, 0)).toEqual([]);
    expect(hiddenOn(out, 99)).toEqual([]);
  });
});

/**
 * `month-view` reads the `+N more` COUNT off `overflow[day]` and only derives
 * the LIST (`hiddenOn`) when the popover actually opens — building it eagerly
 * meant formatting an accessible name for every hidden event in the month on
 * every render, which measured as the single largest cost in the calendar.
 *
 * That split is only sound if the two agree. Pinned here, because a future
 * change to either could make the button say "+3 more" and then list five.
 */
describe("overflow count and hidden list agree", () => {
  const cases: [string, PlacedEvent[], number][] = [
    [
      "a dense single day",
      Array.from({ length: 12 }, (_, i) =>
        placed(`e${i}`, 3, { startMin: 540 + i * 30, endMin: 600 + i * 30 }),
      ),
      3,
    ],
    [
      "spans crossing a week boundary",
      [
        placed("wide", 4, { endDayIndex: 12, allDay: true }),
        placed("wide2", 5, { endDayIndex: 9, allDay: true }),
        ...Array.from({ length: 6 }, (_, i) =>
          placed(`d${i}`, 6, { startMin: 540 + i * 30, endMin: 600 }),
        ),
      ],
      2,
    ],
    [
      "one slot, so almost everything overflows",
      Array.from({ length: 20 }, (_, i) =>
        placed(`s${i}`, i % 7, { startMin: 540, endMin: 600 }),
      ),
      1,
    ],
  ];

  for (const [name, events, slots] of cases) {
    it(name, () => {
      const layout = layoutMonth(events, { dayCount: 42, slots });
      for (let d = 0; d < 42; d++) {
        expect(hiddenOn(layout, d).length, `day ${d}`).toBe(layout.overflow[d]);
      }
    });
  }
});

/* ────────────────────────────────────────────────────────────────────
   Cross-midnight segments — the SAME squared-off edge vocabulary a
   multi-day bar already uses, arriving from the other axis.
   ──────────────────────────────────────────────────────────────────── */

describe("layoutMonth — split events", () => {
  const halves = () => [
    placed("n@0", 0, { startMin: 1380, endMin: 1440, segment: { i: 0, n: 2 } }),
    placed("n@1", 1, { startMin: 0, endMin: 60, segment: { i: 1, n: 2 } }),
  ];

  it("squares off the seam between the two chips", () => {
    const { chips } = layoutMonth(halves(), MONTH);
    expect(chips.map((c) => [c.event.id, c.continuesBefore, c.continuesAfter])).toEqual([
      ["n@0", false, true],
      ["n@1", true, false],
    ]);
  });

  it("still gives an unsplit chip two rounded ends", () => {
    const { chips } = layoutMonth([placed("plain", 3)], MONTH);
    expect([chips[0].continuesBefore, chips[0].continuesAfter]).toEqual([
      false,
      false,
    ]);
  });

  it("composes with a week-row cut on an all-day span", () => {
    // Sun→Tue crosses the 6/7 boundary, so the bar is cut by the ROW as well
    const { chips } = layoutMonth(
      [placed("trip", 5, { endDayIndex: 8, allDay: true })],
      MONTH,
    );
    expect(chips.map((c) => [c.week, c.continuesBefore, c.continuesAfter])).toEqual([
      [0, false, true],
      [1, true, false],
    ]);
  });
});
