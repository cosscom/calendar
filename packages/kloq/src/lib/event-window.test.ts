import { describe, expect, it } from "vitest";
import {
  eventWindow,
  isSortableInstant,
  mayOverlapWindow,
  seriesMayOverlapWindow,
  WINDOW_SLACK_DAYS,
} from "./event-window";
import { projectEvents } from "./projection";
import { formatInstant, resolveView, type CalEvent } from "./calendar-types";
import { rng } from "../bench/seed";

const ANCHOR = new Date(2026, 7, 12);

const ev = (over: Partial<CalEvent> = {}): CalEvent =>
  ({
    id: "e",
    title: "e",
    color: "blue",
    start: "2026-08-12T09:00:00+00:00",
    end: "2026-08-12T10:00:00+00:00",
    ...over,
  }) as CalEvent;

describe("isSortableInstant", () => {
  it("accepts the two spellings the calendar actually stores", () => {
    expect(isSortableInstant("2026-08-12")).toBe(true);
    expect(isSortableInstant("2026-08-12T09:00:00+01:00")).toBe(true);
    expect(isSortableInstant("2026-08-12T09:00:00Z")).toBe(true);
  });

  it("rejects anything that does not sort chronologically", () => {
    // `parseInstant` delegates to `Date.parse`, which takes all of these —
    // and none of them can be compared with `<`
    expect(isSortableInstant("Aug 12, 2026")).toBe(false);
    expect(isSortableInstant("2026/08/12")).toBe(false);
    expect(isSortableInstant("2026-8-12")).toBe(false);
    expect(isSortableInstant("26-08-12")).toBe(false);
    expect(isSortableInstant("")).toBe(false);
    expect(isSortableInstant("2026-08-1")).toBe(false);
  });
});

describe("eventWindow", () => {
  it("widens by the slack at both ends", () => {
    const w = eventWindow(new Date(2026, 7, 10), new Date(2026, 7, 16));
    expect(w.lo).toBe("2026-08-08");
    // exclusive: the last acceptable day is 2026-08-18
    expect(w.hi).toBe("2026-08-19");
    expect(WINDOW_SLACK_DAYS).toBe(2);
  });

  it("rolls over month and year boundaries", () => {
    const w = eventWindow(new Date(2026, 0, 1), new Date(2026, 11, 31));
    expect(w.lo).toBe("2025-12-30");
    expect(w.hi).toBe("2027-01-03");
  });
});

describe("mayOverlapWindow", () => {
  const w = eventWindow(new Date(2026, 7, 10), new Date(2026, 7, 16));

  it("keeps an event inside the window", () => {
    expect(mayOverlapWindow(ev(), w)).toBe(true);
  });

  it("drops an event that ended long before", () => {
    expect(
      mayOverlapWindow(
        ev({ start: "2026-01-02T09:00:00Z", end: "2026-01-02T10:00:00Z" }),
        w,
      ),
    ).toBe(false);
  });

  it("drops an event that starts long after", () => {
    expect(
      mayOverlapWindow(
        ev({ start: "2026-11-02T09:00:00Z", end: "2026-11-02T10:00:00Z" }),
        w,
      ),
    ).toBe(false);
  });

  it("keeps a multi-day span that straddles the window", () => {
    expect(
      mayOverlapWindow(
        ev({ allDay: true, start: "2026-07-01", end: "2026-09-01" }),
        w,
      ),
    ).toBe(true);
  });

  it("stands aside for a recurring master, however stale its own instants", () => {
    expect(
      mayOverlapWindow(
        ev({
          start: "2020-01-02T09:00:00Z",
          end: "2020-01-02T10:00:00Z",
          rrule: "FREQ=WEEKLY",
        }),
        w,
      ),
    ).toBe(true);
  });

  it("stands aside for an instant it cannot compare", () => {
    expect(
      mayOverlapWindow(ev({ start: "Aug 12, 2020", end: "Aug 12, 2020" }), w),
    ).toBe(true);
  });

  it("uses the later bound for a backwards event, which the projection still draws", () => {
    // end before start: the all-day path clamps to `startCol + 1`, so this
    // event IS drawn and must not be filtered out on its bogus end
    expect(
      mayOverlapWindow(
        ev({ allDay: true, start: "2026-08-12", end: "2020-01-01" }),
        w,
      ),
    ).toBe(true);
  });
});

describe("seriesMayOverlapWindow", () => {
  const w = eventWindow(new Date(2026, 7, 10), new Date(2026, 7, 16));

  it("keeps an open-ended series that started long ago", () => {
    expect(seriesMayOverlapWindow("FREQ=WEEKLY", "2020-01-06T09:00:00Z", w)).toBe(
      true,
    );
  });

  it("drops a series that has not begun — no occurrence precedes DTSTART", () => {
    expect(
      seriesMayOverlapWindow("FREQ=DAILY", "2027-01-06T09:00:00Z", w),
    ).toBe(false);
  });

  it("drops a series that ended before the window", () => {
    expect(
      seriesMayOverlapWindow(
        "FREQ=WEEKLY;UNTIL=20250101T235959Z",
        "2024-01-01T09:00:00Z",
        w,
      ),
    ).toBe(false);
  });

  it("keeps a series whose UNTIL is inside or after the window", () => {
    for (const until of ["20260812", "20260816T235959Z", "20270101"]) {
      expect(
        seriesMayOverlapWindow(
          `FREQ=WEEKLY;UNTIL=${until}`,
          "2024-01-01T09:00:00Z",
          w,
        ),
      ).toBe(true);
    }
  });

  it("will not use UNTIL alone when the master itself sits in the window", () => {
    // a rule we cannot parse degrades to one occurrence AT the master start,
    // and a host engine may ignore UNTIL entirely — so a past UNTIL is only
    // ever trusted alongside an out-of-window master
    expect(
      seriesMayOverlapWindow(
        "FREQ=BOGUS;UNTIL=20200101",
        "2026-08-12T09:00:00Z",
        w,
      ),
    ).toBe(true);
  });

  it("ignores a malformed UNTIL rather than guessing", () => {
    for (const rule of ["FREQ=WEEKLY;UNTIL=", "FREQ=WEEKLY;UNTIL=20xx0101"]) {
      expect(seriesMayOverlapWindow(rule, "2024-01-01T09:00:00Z", w)).toBe(true);
    }
  });

  it("does not use COUNT — bounding it means walking the rule", () => {
    expect(
      seriesMayOverlapWindow("FREQ=DAILY;COUNT=3", "2020-01-01T09:00:00Z", w),
    ).toBe(true);
  });

  it("stands aside for a start it cannot compare", () => {
    expect(seriesMayOverlapWindow("FREQ=DAILY", "Jan 1, 2020", w)).toBe(true);
  });

  it("matches full expansion on a mixed bag of series", () => {
    const view = resolveView("week", 1, ANCHOR);
    const window = eventWindow(view.days[0], view.days[view.dayCount - 1]);
    const rules: [string, string][] = [
      ["FREQ=WEEKLY", "2020-01-06T09:00:00Z"],
      ["FREQ=WEEKLY;UNTIL=20200301T000000Z", "2020-01-06T09:00:00Z"],
      ["FREQ=DAILY;COUNT=5", "2020-01-06T09:00:00Z"],
      ["FREQ=DAILY", "2027-01-06T09:00:00Z"],
      ["FREQ=MONTHLY", "2026-08-12T09:00:00Z"],
      ["FREQ=YEARLY;UNTIL=20300101", "2019-08-12T09:00:00Z"],
      ["FREQ=BOGUS;UNTIL=20200101", "2026-08-12T09:00:00Z"],
    ];
    for (const [rrule, start] of rules) {
      if (seriesMayOverlapWindow(rrule, start, window)) continue;
      const e = ev({ rrule, start, end: start });
      expect(
        projectEvents([e], view).all,
        `skipped a series with visible occurrences: ${rrule} from ${start}`,
      ).toHaveLength(0);
    }
  });
});

/* ────────────────────────────────────────────────────────────────────
   The invariant that matters.

   The filter is an optimisation, so its ONLY contract is: never drop
   something the projection would have kept. Tested differentially — for every
   generated event, `mayOverlapWindow === false` must imply that projecting
   that event alone produces nothing.
   ──────────────────────────────────────────────────────────────────── */

describe("the prefilter never drops a placeable event", () => {
  const views = [
    resolveView("week", 1, ANCHOR),
    resolveView("month", 1, ANCHOR),
    resolveView("agenda", 1, ANCHOR),
    resolveView("day", 1, ANCHOR),
    resolveView(3, 0, ANCHOR),
  ];

  const zones = [undefined, "Asia/Tokyo", "Pacific/Kiritimati", "Pacific/Niue"];

  it("holds over 5k random events × 5 views × 4 display zones", () => {
    const rand = rng(20260812);
    const events: CalEvent[] = [];
    for (let i = 0; i < 5_000; i++) {
      // deliberately concentrated NEAR the window, where the boundary cases
      // are — a uniform year would almost never hit the interesting days
      const day = new Date(ANCHOR);
      day.setDate(day.getDate() + Math.floor(rand() * 90) - 45);
      day.setHours(0, 0, 0, 0);
      const allDay = rand() < 0.2;
      if (allDay) {
        const end = new Date(day);
        end.setDate(end.getDate() + Math.floor(rand() * 5) - 1); // sometimes backwards
        events.push(
          ev({
            id: `a${i}`,
            allDay: true,
            start: dateOnly(day),
            end: dateOnly(end),
          }),
        );
        continue;
      }
      const start = new Date(day);
      // include the midnight edges, which is where a zone shift changes the day
      start.setMinutes(Math.floor(rand() * 1440));
      const end = new Date(start);
      end.setMinutes(end.getMinutes() + Math.floor(rand() * 3000) - 60);
      events.push({
        ...ev({ id: `t${i}` }),
        start: formatInstant(start),
        end: formatInstant(end),
      });
    }

    // failures are collected rather than asserted in the loop: an `expect`
    // per iteration is the slowest thing in the test by far, and a list of
    // every counterexample is more useful than the first one
    const wrongly: string[] = [];
    let rejected = 0;
    for (const view of views) {
      for (const timeZone of zones) {
        const window = eventWindow(view.days[0], view.days[view.dayCount - 1]);
        for (const e of events) {
          if (mayOverlapWindow(e, window)) continue;
          rejected++;
          if (projectEvents([e], view, { timeZone }).all.length > 0)
            wrongly.push(`${view.kind}/${timeZone}: ${JSON.stringify(e)}`);
        }
      }
    }
    expect(wrongly).toEqual([]);
    // the filter must actually be doing something, or the test proves nothing
    expect(rejected).toBeGreaterThan(10_000);
  });

  it("projecting the whole store gives the same answer as projecting it one at a time", () => {
    const rand = rng(7);
    const events: CalEvent[] = [];
    for (let i = 0; i < 2_000; i++) {
      const day = new Date(ANCHOR);
      day.setDate(day.getDate() + Math.floor(rand() * 60) - 30);
      day.setHours(Math.floor(rand() * 24), Math.floor(rand() * 60), 0, 0);
      const end = new Date(day);
      end.setMinutes(end.getMinutes() + 30 + Math.floor(rand() * 600));
      events.push({
        ...ev({ id: `x${i}` }),
        start: formatInstant(day),
        end: formatInstant(end),
      });
    }
    for (const view of views) {
      const bulk = projectEvents(events, view).all.map((p) => p.id);
      // one at a time still runs the filter, but against the same window, so
      // this pins that batching changes nothing
      const one = events.flatMap((e) => projectEvents([e], view).all.map((p) => p.id));
      expect(bulk.sort()).toEqual(one.sort());
    }
  });
});

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateOnly = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
