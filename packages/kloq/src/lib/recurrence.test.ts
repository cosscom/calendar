import { afterEach, describe, expect, it } from "vitest";
import {
  formatInstant,
  parseInstant,
  toDateOnlyString,
  wallMinutesBetween,
  type CalEvent,
} from "./calendar-types";
import {
  canExpand,
  deleteOccurrence,
  editOccurrence,
  expandRecurrence,
  exdatesOf,
  getRecurrenceEngine,
  isOccurrenceKey,
  entriesFor,
  masterIdOf,
  segmentIndexOf,
  segmentKey,
  withoutSegment,
  nextOccurrence,
  nodeFor,
  nodesFor,
  occurrenceKey,
  occurrenceStartOf,
  previousOccurrence,
  registerRecurrenceEngine,
  applyPlan,
  type Occurrence,
  type RecurringEvent,
} from "./recurrence";

/* ────────────────────────────────────────────────────────────────────
   Every date here is built with the LOCAL `Date(y, m, d, …)` constructor
   and every assertion is phrased against local wall-clock fields, so the
   suite passes in any timezone — the same discipline `calendar-types.test`
   holds itself to, and the only way the DST cases mean anything.
   ──────────────────────────────────────────────────────────────────── */

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  formatInstant(new Date(y, m - 1, d, h, min, 0, 0));

const dayOf = (y: number, m: number, d: number) =>
  toDateOnlyString(new Date(y, m - 1, d));

const range = (from: Date, to: Date) => ({ start: from, end: to });
const between = (
  y1: number, m1: number, d1: number,
  y2: number, m2: number, d2: number,
) => range(new Date(y1, m1 - 1, d1), new Date(y2, m2 - 1, d2));

const timed = (
  rrule: string | undefined,
  start: string,
  end: string,
  extra: Partial<RecurringEvent> = {},
): RecurringEvent =>
  ({ id: "m1", title: "S", color: "blue", rrule, start, end, ...extra }) as RecurringEvent;

/** Mon 9 Feb 2026, 9:00–9:30. Feb 2026 starts on a Sunday. */
const standup = (rrule: string, extra: Partial<RecurringEvent> = {}) =>
  timed(rrule, at(2026, 2, 9, 9), at(2026, 2, 9, 9, 30), extra);

const starts = (event: CalEvent, r: { start: Date; end: Date }) =>
  expandRecurrence(event, r).occurrences.map((o) => o.start);

/** Local wall-clock hour of an occurrence — the DST assertion. */
const hourOf = (instant: string) => new Date(parseInstant(instant)).getHours();

const localDay = (instant: string) => {
  const d = new Date(parseInstant(instant));
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()] as const;
};

afterEach(() => registerRecurrenceEngine(null));

/* ── identity ─────────────────────────────────────────────────────── */

describe("occurrence keys", () => {
  it("round-trips a master id and an occurrence start", () => {
    const key = occurrenceKey("ev-1", at(2026, 2, 9, 9));
    expect(masterIdOf(key)).toBe("ev-1");
    expect(occurrenceStartOf(key)).toBe(at(2026, 2, 9, 9));
    expect(isOccurrenceKey(key)).toBe(true);
  });

  it("leaves a bare id alone — the non-recurring path must not change", () => {
    expect(occurrenceKey("ev-1")).toBe("ev-1");
    expect(occurrenceKey("ev-1", null)).toBe("ev-1");
    expect(masterIdOf("ev-1")).toBe("ev-1");
    expect(occurrenceStartOf("ev-1")).toBeNull();
    expect(isOccurrenceKey("ev-1")).toBe(false);
  });

  it("finds every registered node for a store id", () => {
    const registry = new Map<string, string>([
      ["plain", "n0"],
      [occurrenceKey("m1", at(2026, 2, 9, 9)), "n1"],
      [occurrenceKey("m1", at(2026, 2, 16, 9)), "n2"],
      [occurrenceKey("m2", at(2026, 2, 9, 9)), "n3"],
    ]);
    expect(nodesFor(registry, "m1")).toEqual(["n1", "n2"]);
    expect(nodeFor(registry, "m1")).toBe("n1");
    // an exact hit short-circuits, so the common case never scans
    expect(nodesFor(registry, "plain")).toEqual(["n0"]);
    expect(nodeFor(registry, "nobody")).toBeUndefined();
  });

  it("survives a master id that contains the separator", () => {
    const key = occurrenceKey("weird#id", at(2026, 2, 9, 9));
    expect(masterIdOf(key)).toBe("weird#id");
    // …and a bare one is still bare, because the tail isn't an instant
    expect(masterIdOf("weird#id")).toBe("weird#id");
  });

  it("does not mistake a Date.parse-able tail for an occurrence", () => {
    // Date.parse accepts all of these; the placement grammar must not
    for (const id of ["evt#5", "sprint#2024", "task#12/25", "note#Mar 5", "x#2026-02"]) {
      expect(masterIdOf(id)).toBe(id);
      expect(occurrenceStartOf(id)).toBeNull();
    }
    // the real shapes still parse — zoned, UTC and date-only
    expect(masterIdOf("m1#2026-02-11T09:00:00+00:00")).toBe("m1");
    expect(masterIdOf("m1#2026-02-11T09:00:00Z")).toBe("m1");
    expect(masterIdOf("m1#2026-02-11")).toBe("m1");
    expect(masterIdOf("m1#2026-02-11T09:00:00Z@1")).toBe("m1");
  });
});

/* ── segment keys — the second identity axis ──────────────────────── */

describe("segment keys", () => {
  it("leaves a single-segment placement byte-identical", () => {
    expect(segmentKey("ev-1", 0, 1)).toBe("ev-1");
    expect(segmentIndexOf("ev-1")).toBeNull();
    expect(withoutSegment("ev-1")).toBe("ev-1");
  });

  it("round-trips an index", () => {
    const key = segmentKey("ev-1", 1, 2);
    expect(key).toBe("ev-1@1");
    expect(segmentIndexOf(key)).toBe(1);
    expect(withoutSegment(key)).toBe("ev-1");
    expect(masterIdOf(key)).toBe("ev-1");
  });

  it("composes with an occurrence key — occurrence first, segment outermost", () => {
    const key = segmentKey(occurrenceKey("m1", at(2026, 2, 9, 23)), 1, 2);
    expect(masterIdOf(key)).toBe("m1");
    expect(occurrenceStartOf(key)).toBe(at(2026, 2, 9, 23));
    expect(isOccurrenceKey(key)).toBe(true);
    expect(segmentIndexOf(key)).toBe(1);
    expect(withoutSegment(key)).toBe(occurrenceKey("m1", at(2026, 2, 9, 23)));
  });

  it("does not mistake an @ inside a master id for a segment", () => {
    // an id that looks like an email address is a real thing a host will pass
    expect(segmentIndexOf("sean@cal.com")).toBeNull();
    expect(withoutSegment("sean@cal.com")).toBe("sean@cal.com");
    expect(masterIdOf("sean@cal.com")).toBe("sean@cal.com");
    // …and one that really is split still resolves
    expect(masterIdOf(segmentKey("sean@cal.com", 1, 2))).toBe("sean@cal.com");
  });

  it("finds every node of a SPLIT event, master id in hand", () => {
    const registry = new Map<string, string>([
      [segmentKey("m1", 0, 2), "n0"],
      [segmentKey("m1", 1, 2), "n1"],
      ["other", "n2"],
    ]);
    expect(nodesFor(registry, "m1")).toEqual(["n0", "n1"]);
    expect(entriesFor(registry, "m1")).toEqual([
      ["m1@0", "n0"],
      ["m1@1", "n1"],
    ]);
  });

  it("finds every node of a split RECURRING instance too", () => {
    const a = occurrenceKey("m1", at(2026, 2, 9, 23));
    const b = occurrenceKey("m1", at(2026, 2, 10, 23));
    const registry = new Map<string, string>([
      [segmentKey(a, 0, 2), "a0"],
      [segmentKey(a, 1, 2), "a1"],
      [segmentKey(b, 0, 2), "b0"],
      [segmentKey(b, 1, 2), "b1"],
    ]);
    expect(nodesFor(registry, "m1")).toEqual(["a0", "a1", "b0", "b1"]);
  });
});

/* ── the un-ruled and the un-expandable ───────────────────────────── */

describe("expandRecurrence — degrade paths", () => {
  it("expands an event with no rule to itself", () => {
    const e = timed(undefined, at(2026, 2, 9, 9), at(2026, 2, 9, 10));
    const out = expandRecurrence(e, between(2026, 2, 9, 2026, 2, 16));
    expect(out.occurrences).toEqual([
      { start: e.start, end: e.end, index: 0, isFirst: true },
    ]);
    expect(out.truncated).toBe(false);
  });

  it("expands a rule we can't model to ONE occurrence, not a wrong series", () => {
    // BYWEEKNO is valid RFC 5545 and outside what we expand. Guessing yearly
    // on the DTSTART date would draw a series the user never wrote.
    const e = standup("FREQ=YEARLY;BYWEEKNO=32");
    expect(canExpand(e.rrule)).toBe(false);
    expect(starts(e, between(2026, 1, 1, 2027, 1, 1))).toEqual([e.start]);
  });

  it("drops an event whose instants don't parse", () => {
    const e = timed("FREQ=DAILY", "not a date", "also not");
    expect(expandRecurrence(e, between(2026, 2, 9, 2026, 2, 16)).occurrences).toEqual(
      [],
    );
  });

  it("says which rules it can expand", () => {
    expect(canExpand("FREQ=WEEKLY;BYDAY=MO")).toBe(true);
    expect(canExpand("FREQ=MONTHLY;BYDAY=-1FR")).toBe(true);
    expect(canExpand("nonsense")).toBe(false);
    expect(canExpand(undefined)).toBe(false);
    expect(canExpand("")).toBe(false);
  });
});

/* ── frequencies ──────────────────────────────────────────────────── */

describe("expandRecurrence — DAILY / WEEKLY", () => {
  it("walks every day", () => {
    const e = standup("FREQ=DAILY");
    expect(starts(e, between(2026, 2, 9, 2026, 2, 13))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 10, 9),
      at(2026, 2, 11, 9),
      at(2026, 2, 12, 9),
    ]);
  });

  it("honours INTERVAL from DTSTART, not from the range", () => {
    const e = standup("FREQ=DAILY;INTERVAL=3");
    expect(starts(e, between(2026, 2, 12, 2026, 2, 20))).toEqual([
      at(2026, 2, 12, 9),
      at(2026, 2, 15, 9),
      at(2026, 2, 18, 9),
    ]);
  });

  it("never emits an occurrence before DTSTART", () => {
    const e = standup("FREQ=DAILY");
    expect(starts(e, between(2026, 2, 1, 2026, 2, 11))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 10, 9),
    ]);
  });

  it("expands BYDAY across the week", () => {
    const e = standup("FREQ=WEEKLY;BYDAY=MO,WE,FR");
    expect(starts(e, between(2026, 2, 9, 2026, 2, 16))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 11, 9),
      at(2026, 2, 13, 9),
    ]);
  });

  it("counts weekly INTERVAL in WKST-aligned weeks", () => {
    const e = standup("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO");
    expect(starts(e, between(2026, 2, 9, 2026, 3, 16))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 23, 9),
      at(2026, 3, 9, 9),
    ]);
  });

  it("takes the anchor's own weekday when BYDAY is absent", () => {
    const e = standup("FREQ=WEEKLY");
    expect(starts(e, between(2026, 2, 9, 2026, 3, 2))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 16, 9),
      at(2026, 2, 23, 9),
    ]);
  });

  it("expands the every-weekday preset the builder emits", () => {
    const e = standup("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    const out = starts(e, between(2026, 2, 9, 2026, 2, 16));
    expect(out).toHaveLength(5);
    expect(out.map((s) => localDay(s)[2])).toEqual([9, 10, 11, 12, 13]);
  });
});

describe("expandRecurrence — MONTHLY", () => {
  it("skips months too short for BYMONTHDAY=31 rather than clamping", () => {
    const e = timed(
      "FREQ=MONTHLY;BYMONTHDAY=31",
      at(2026, 1, 31, 9),
      at(2026, 1, 31, 10),
    );
    const out = starts(e, between(2026, 1, 1, 2026, 8, 1)).map(localDay);
    // Jan 31, Mar 31, May 31, Jul 31 — never a "Feb 28" stand-in
    expect(out).toEqual([
      [2026, 1, 31],
      [2026, 3, 31],
      [2026, 5, 31],
      [2026, 7, 31],
    ]);
  });

  it("does the same with no BY-part at all (the anchor's day of month)", () => {
    const e = timed("FREQ=MONTHLY", at(2026, 1, 30, 9), at(2026, 1, 30, 10));
    const out = starts(e, between(2026, 1, 1, 2026, 5, 1)).map((s) => localDay(s)[1]);
    expect(out).toEqual([1, 3, 4]); // February has no 30th
  });

  it("reads a negative BYMONTHDAY back from the end of the month", () => {
    const e = timed("FREQ=MONTHLY;BYMONTHDAY=-1", at(2026, 1, 31, 9), at(2026, 1, 31, 10));
    expect(starts(e, between(2026, 1, 1, 2026, 4, 1)).map(localDay)).toEqual([
      [2026, 1, 31],
      [2026, 2, 28],
      [2026, 3, 31],
    ]);
  });

  it("finds the LAST Friday with -1FR, in months with four and with five", () => {
    const e = timed("FREQ=MONTHLY;BYDAY=-1FR", at(2026, 1, 30, 9), at(2026, 1, 30, 10));
    expect(starts(e, between(2026, 1, 1, 2026, 6, 1)).map(localDay)).toEqual([
      [2026, 1, 30],
      [2026, 2, 27],
      [2026, 3, 27],
      [2026, 4, 24],
      [2026, 5, 29],
    ]);
  });

  it("finds the second Monday with 2MO", () => {
    const e = standup("FREQ=MONTHLY;BYDAY=2MO");
    expect(starts(e, between(2026, 2, 1, 2026, 5, 1)).map(localDay)).toEqual([
      [2026, 2, 9],
      [2026, 3, 9],
      [2026, 4, 13],
    ]);
  });

  it("expands the BYSETPOS spelling of the same idea", () => {
    // `BYDAY=MO;BYSETPOS=2` and `BYDAY=2MO` are two ways to say one thing,
    // and both appear in the wild — including from our own builder.
    const a = standup("FREQ=MONTHLY;BYDAY=MO;BYSETPOS=2");
    const b = standup("FREQ=MONTHLY;BYDAY=2MO");
    const r = between(2026, 2, 1, 2026, 6, 1);
    expect(starts(a, r)).toEqual(starts(b, r));
  });

  it("takes the last weekday of the month with BYSETPOS=-1", () => {
    const e = timed(
      "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
      at(2026, 1, 30, 9),
      at(2026, 1, 30, 10),
    );
    expect(starts(e, between(2026, 1, 1, 2026, 4, 1)).map(localDay)).toEqual([
      [2026, 1, 30],
      [2026, 2, 27],
      [2026, 3, 31],
    ]);
  });

  it("emits every matching weekday when BYDAY carries no ordinal", () => {
    const e = standup("FREQ=MONTHLY;BYDAY=MO");
    expect(starts(e, between(2026, 2, 1, 2026, 3, 1)).map(localDay)).toEqual([
      [2026, 2, 9],
      [2026, 2, 16],
      [2026, 2, 23],
    ]);
  });
});

describe("expandRecurrence — YEARLY", () => {
  it("expands the annual preset", () => {
    const e = standup("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=9");
    expect(starts(e, between(2026, 1, 1, 2029, 1, 1)).map(localDay)).toEqual([
      [2026, 2, 9],
      [2027, 2, 9],
      [2028, 2, 9],
    ]);
  });

  it("handles a leap-day anniversary by skipping non-leap years", () => {
    const e = timed(
      "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29",
      at(2028, 2, 29, 9),
      at(2028, 2, 29, 10),
    );
    expect(starts(e, between(2028, 1, 1, 2034, 1, 1)).map(localDay)).toEqual([
      [2028, 2, 29],
      [2032, 2, 29],
    ]);
  });

  it("takes the anchor's month and day when no BY-part is given", () => {
    const e = standup("FREQ=YEARLY");
    expect(starts(e, between(2026, 1, 1, 2028, 6, 1)).map(localDay)).toEqual([
      [2026, 2, 9],
      [2027, 2, 9],
      [2028, 2, 9],
    ]);
  });

  it("expands the nth weekday of a named month", () => {
    const e = standup("FREQ=YEARLY;BYMONTH=11;BYDAY=4TH");
    expect(
      starts(e, between(2026, 1, 1, 2028, 1, 1)).map(localDay),
    ).toEqual([
      [2026, 11, 26],
      [2027, 11, 25],
    ]);
  });
});

/* ── ends ─────────────────────────────────────────────────────────── */

describe("expandRecurrence — COUNT and UNTIL", () => {
  it("stops after COUNT occurrences, counted from DTSTART", () => {
    const e = standup("FREQ=DAILY;COUNT=3");
    expect(starts(e, between(2026, 2, 1, 2026, 3, 1))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 10, 9),
      at(2026, 2, 11, 9),
    ]);
  });

  it("keeps COUNT ordinal even when the range starts mid-series", () => {
    const e = standup("FREQ=DAILY;COUNT=3");
    const out = expandRecurrence(e, between(2026, 2, 10, 2026, 3, 1));
    expect(out.occurrences.map((o) => o.index)).toEqual([1, 2]);
    expect(out.occurrences.map((o) => o.isFirst)).toEqual([false, false]);
  });

  it("treats UNTIL as inclusive", () => {
    const on = standup("FREQ=DAILY;UNTIL=20260211T090000");
    expect(starts(on, between(2026, 2, 1, 2026, 3, 1))).toHaveLength(3);
    const before = standup("FREQ=DAILY;UNTIL=20260211T085900");
    expect(starts(before, between(2026, 2, 1, 2026, 3, 1))).toHaveLength(2);
  });

  it("reads a date-only UNTIL as the start of that day", () => {
    const e = standup("FREQ=DAILY;UNTIL=20260211");
    // 09:00 on the 11th is after 00:00 on the 11th, so the 10th is the last
    expect(starts(e, between(2026, 2, 1, 2026, 3, 1))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 10, 9),
    ]);
  });
});

/* ── boundedness ──────────────────────────────────────────────────── */

describe("expandRecurrence — bounds", () => {
  it("never runs away on an unbounded daily rule", () => {
    const e = standup("FREQ=DAILY");
    // a decade-wide window: the limit, not the range, decides the size
    const out = expandRecurrence(e, between(2026, 1, 1, 2036, 1, 1), { limit: 50 });
    expect(out.occurrences).toHaveLength(50);
    expect(out.truncated).toBe(true);
  });

  it("reports truncation when the iteration cap bites", () => {
    const e = standup("FREQ=DAILY");
    const out = expandRecurrence(e, between(2026, 1, 1, 2036, 1, 1), {
      maxIterations: 5,
    });
    expect(out.occurrences).toHaveLength(5);
    expect(out.truncated).toBe(true);
  });

  it("does NOT claim truncation for a series that simply ended", () => {
    const e = standup("FREQ=DAILY;COUNT=3");
    const out = expandRecurrence(e, between(2026, 1, 1, 2036, 1, 1));
    expect(out.occurrences).toHaveLength(3);
    expect(out.truncated).toBe(false);
  });

  it("terminates on a range that ends before the series starts", () => {
    const e = standup("FREQ=DAILY");
    const out = expandRecurrence(e, between(2020, 1, 1, 2020, 2, 1));
    expect(out.occurrences).toEqual([]);
    expect(out.truncated).toBe(false);
  });
});

/* ── DST ──────────────────────────────────────────────────────────── */

describe("expandRecurrence — DST", () => {
  /** Windows containing a transition in every widely-used timezone. */
  const TRANSITIONS: [number, number, number, number][] = [
    [2026, 3, 2026, 4], // US + EU spring forward
    [2026, 10, 2026, 11], // EU + AU/US shifts
    [2026, 9, 2026, 11], // AU spring forward, southern hemisphere
    [2026, 11, 2026, 12], // US fall back
  ];

  it("keeps the wall-clock hour across a transition, both directions", () => {
    for (const [y1, m1, y2, m2] of TRANSITIONS) {
      const e = timed("FREQ=DAILY", at(y1, m1, 1, 9), at(y1, m1, 1, 10));
      const out = expandRecurrence(e, between(y1, m1, 1, y2, m2, 1));
      expect(out.occurrences.length).toBeGreaterThan(20);
      for (const o of out.occurrences) {
        // 9am stays 9am. An expansion that added 86_400_000ms would drift to
        // 8am or 10am for the rest of the series after the transition.
        expect(hourOf(o.start)).toBe(9);
      }
    }
  });

  it("keeps every occurrence's DURATION across a transition", () => {
    for (const [y1, m1, y2, m2] of TRANSITIONS) {
      const e = timed("FREQ=DAILY", at(y1, m1, 1, 9), at(y1, m1, 1, 10));
      for (const o of expandRecurrence(e, between(y1, m1, 1, y2, m2, 1)).occurrences) {
        expect(wallMinutesBetween(o.start, o.end)).toBe(60);
      }
    }
  });

  it("keeps a weekly 9am standup at 9am for a whole year", () => {
    const e = standup("FREQ=WEEKLY;BYDAY=MO");
    const out = expandRecurrence(e, between(2026, 2, 9, 2027, 2, 9));
    expect(out.occurrences.length).toBeGreaterThan(50);
    for (const o of out.occurrences) expect(hourOf(o.start)).toBe(9);
  });

  it("emits offsets that round-trip — the instant means the wall time", () => {
    const e = standup("FREQ=DAILY");
    for (const o of expandRecurrence(e, between(2026, 3, 25, 2026, 4, 5)).occurrences) {
      expect(formatInstant(new Date(parseInstant(o.start)))).toBe(o.start);
    }
  });

  it("survives an occurrence landing in a spring-forward gap", () => {
    // 02:30 doesn't exist on a US spring-forward morning; `Date` normalises
    // it forward. The rule is only that the event still HAS a duration.
    const e = timed("FREQ=DAILY", at(2026, 3, 6, 2, 30), at(2026, 3, 6, 3, 30));
    for (const o of expandRecurrence(e, between(2026, 3, 6, 2026, 3, 12)).occurrences) {
      expect(wallMinutesBetween(o.start, o.end)).toBeGreaterThan(0);
      expect(parseInstant(o.end)).toBeGreaterThan(parseInstant(o.start));
    }
  });
});

/* ── all-day ──────────────────────────────────────────────────────── */

describe("expandRecurrence — all-day", () => {
  const ooo = (rrule: string) =>
    ({
      id: "ooo",
      title: "OOO",
      color: "rose",
      allDay: true,
      rrule,
      start: dayOf(2026, 2, 12),
      end: dayOf(2026, 2, 14), // EXCLUSIVE — a two-day span
    }) as RecurringEvent;

  it("keeps date-only instants and the exclusive end", () => {
    const out = expandRecurrence(ooo("FREQ=WEEKLY;BYDAY=TH"), between(2026, 2, 9, 2026, 3, 2));
    expect(out.occurrences.map((o) => [o.start, o.end])).toEqual([
      [dayOf(2026, 2, 12), dayOf(2026, 2, 14)],
      [dayOf(2026, 2, 19), dayOf(2026, 2, 21)],
      [dayOf(2026, 2, 26), dayOf(2026, 2, 28)],
    ]);
  });

  it("returns a span that STARTED before the window but overlaps it", () => {
    // The rule the seam's contract spells out: overlap, not containment. A
    // chip whose first day scrolled off the top must not vanish.
    const out = expandRecurrence(
      ooo("FREQ=WEEKLY;BYDAY=TH"),
      range(new Date(2026, 1, 13), new Date(2026, 1, 14)),
    );
    expect(out.occurrences.map((o) => o.start)).toEqual([dayOf(2026, 2, 12)]);
  });
});

/* ── EXDATE ───────────────────────────────────────────────────────── */

describe("expandRecurrence — exdates", () => {
  it("skips an excluded occurrence", () => {
    const e = standup("FREQ=DAILY", { exdates: [at(2026, 2, 10, 9)] });
    expect(starts(e, between(2026, 2, 9, 2026, 2, 12))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 11, 9),
    ]);
  });

  it("matches a date-only exclusion against the occurrence's day", () => {
    const e = standup("FREQ=DAILY", { exdates: [dayOf(2026, 2, 10)] });
    expect(starts(e, between(2026, 2, 9, 2026, 2, 12))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 11, 9),
    ]);
  });

  it("still consumes an ordinal — COUNT counts the series, not the survivors", () => {
    const e = standup("FREQ=DAILY;COUNT=3", { exdates: [at(2026, 2, 10, 9)] });
    const out = expandRecurrence(e, between(2026, 2, 1, 2026, 3, 1));
    expect(out.occurrences.map((o) => o.index)).toEqual([0, 2]);
    // …and the series does NOT run on to a fourth day to make up the count
    expect(out.occurrences.map((o) => o.start)).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 11, 9),
    ]);
  });

  it("reads exdates off an event that doesn't declare them", () => {
    expect(exdatesOf(standup("FREQ=DAILY"))).toEqual([]);
  });
});

/* ── the seam ─────────────────────────────────────────────────────── */

describe("registerRecurrenceEngine", () => {
  it("substitutes a host engine for the built-in", () => {
    const fake: Occurrence[] = [
      { start: at(2030, 1, 1, 9), end: at(2030, 1, 1, 10), index: 0, isFirst: true },
    ];
    registerRecurrenceEngine(() => ({ occurrences: fake, truncated: false }));
    expect(getRecurrenceEngine()(standup("FREQ=DAILY"), between(2026, 2, 9, 2026, 2, 10))
      .occurrences).toBe(fake);
    registerRecurrenceEngine(null);
    expect(getRecurrenceEngine()).toBe(expandRecurrence);
  });
});

/* ── stepping ─────────────────────────────────────────────────────── */

describe("nextOccurrence / previousOccurrence", () => {
  const weekly = standup("FREQ=WEEKLY;BYDAY=MO");

  it("steps forward and back", () => {
    expect(nextOccurrence(weekly, at(2026, 2, 9, 9))?.start).toBe(at(2026, 2, 16, 9));
    expect(previousOccurrence(weekly, at(2026, 2, 23, 9))?.start).toBe(
      at(2026, 2, 16, 9),
    );
  });

  it("returns null at the ends of a bounded series", () => {
    const bounded = standup("FREQ=WEEKLY;BYDAY=MO;COUNT=2");
    expect(nextOccurrence(bounded, at(2026, 2, 16, 9))).toBeNull();
    expect(previousOccurrence(bounded, at(2026, 2, 9, 9))).toBeNull();
  });

  it("finds a widely-spaced next occurrence", () => {
    const rare = standup("FREQ=YEARLY;INTERVAL=4;BYMONTH=2;BYMONTHDAY=9");
    expect(nextOccurrence(rare, at(2026, 2, 9, 9))?.start).toBe(at(2030, 2, 9, 9));
  });

  it("carries the ordinal, which is what the panel's stepper shows", () => {
    expect(nextOccurrence(weekly, at(2026, 2, 9, 9))?.index).toBe(1);
    expect(previousOccurrence(weekly, at(2026, 3, 2, 9))?.index).toBe(2);
  });
});

/* ── scope transforms ─────────────────────────────────────────────── */

const occurrenceOf = (event: CalEvent, n: number): Occurrence => {
  const out = expandRecurrence(event, between(2026, 1, 1, 2027, 1, 1));
  return out.occurrences[n];
};

/** A minimal store, so a plan can be asserted as the state it produces. */
const fakeStore = (events: RecurringEvent[]) => {
  let list = [...events];
  return {
    add: (e: CalEvent) => list.push(e as RecurringEvent),
    update: (id: string, patch: Record<string, unknown>) => {
      list = list.map((e) => (e.id === id ? ({ ...e, ...patch } as RecurringEvent) : e));
    },
    remove: (id: string) => {
      list = list.filter((e) => e.id !== id);
    },
    get all() {
      return list;
    },
  };
};

describe("deleteOccurrence", () => {
  const weekly = standup("FREQ=WEEKLY;BYDAY=MO");

  it("this event → an EXDATE on the master", () => {
    const occ = occurrenceOf(weekly, 2);
    const store = fakeStore([weekly]);
    applyPlan(store, deleteOccurrence(weekly, occ, "this"));
    expect(store.all).toHaveLength(1);
    expect(exdatesOf(store.all[0])).toEqual([occ.start]);
    // …and the series now has a hole exactly there
    expect(starts(store.all[0], between(2026, 2, 9, 2026, 3, 9))).not.toContain(
      occ.start,
    );
  });

  it("accumulates exdates rather than replacing them", () => {
    const seeded = standup("FREQ=WEEKLY;BYDAY=MO", { exdates: [at(2026, 2, 16, 9)] });
    const plan = deleteOccurrence(seeded, occurrenceOf(seeded, 2), "this");
    expect(plan.ops[0]).toMatchObject({
      type: "update",
      patch: { exdates: [at(2026, 2, 16, 9), at(2026, 3, 2, 9)] },
    });
  });

  it("this and following → the master stops before this occurrence", () => {
    const occ = occurrenceOf(weekly, 2);
    const store = fakeStore([weekly]);
    applyPlan(store, deleteOccurrence(weekly, occ, "following"));
    expect(store.all).toHaveLength(1);
    expect(starts(store.all[0], between(2026, 2, 1, 2026, 4, 1))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 16, 9),
    ]);
  });

  it("this and following, from the FIRST occurrence, removes the series", () => {
    const plan = deleteOccurrence(weekly, occurrenceOf(weekly, 0), "following");
    expect(plan.ops).toEqual([{ type: "remove", id: "m1" }]);
  });

  it("reduces COUNT rather than converting it to UNTIL", () => {
    const counted = standup("FREQ=WEEKLY;BYDAY=MO;COUNT=6");
    const plan = deleteOccurrence(counted, occurrenceOf(counted, 4), "following");
    expect(plan.ops[0]).toMatchObject({ patch: { rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4" } });
  });

  it("all events → remove the master", () => {
    expect(deleteOccurrence(weekly, occurrenceOf(weekly, 3), "all").ops).toEqual([
      { type: "remove", id: "m1" },
    ]);
  });

  it("treats a rule-less event as a plain delete under any scope", () => {
    const one = timed(undefined, at(2026, 2, 9, 9), at(2026, 2, 9, 10));
    const occ: Occurrence = { start: one.start, end: one.end, index: 0, isFirst: true };
    for (const scope of ["this", "following", "all"] as const) {
      expect(deleteOccurrence(one, occ, scope).ops).toEqual([
        { type: "remove", id: "m1" },
      ]);
    }
  });
});

describe("editOccurrence", () => {
  const weekly = standup("FREQ=WEEKLY;BYDAY=MO");
  const makeId = () => "new-1";

  it("this event → EXDATE + a detached single event", () => {
    const occ = occurrenceOf(weekly, 2);
    const store = fakeStore([weekly]);
    const plan = editOccurrence(weekly, occ, { title: "Moved" }, "this", { makeId });
    applyPlan(store, plan);
    expect(plan.selectId).toBe("new-1");
    expect(store.all).toHaveLength(2);

    const [master, detached] = store.all;
    expect(exdatesOf(master)).toEqual([occ.start]);
    expect(detached).toMatchObject({
      id: "new-1",
      title: "Moved",
      start: occ.start,
      end: occ.end,
      rrule: undefined,
      recurrenceId: occ.start,
    });
    // the detached copy is a single event, not a second series
    expect(starts(detached, between(2026, 1, 1, 2027, 1, 1))).toEqual([occ.start]);
  });

  it("this event, moved in time, keeps the moved instants", () => {
    const occ = occurrenceOf(weekly, 1);
    const plan = editOccurrence(
      weekly,
      occ,
      { start: at(2026, 2, 16, 14), end: at(2026, 2, 16, 15) },
      "this",
      { makeId },
    );
    expect(plan.ops[1]).toMatchObject({
      type: "add",
      event: { start: at(2026, 2, 16, 14), end: at(2026, 2, 16, 15) },
    });
  });

  it("this event with no explicit end keeps the occurrence's duration", () => {
    const occ = occurrenceOf(weekly, 1);
    const plan = editOccurrence(weekly, occ, { start: at(2026, 2, 16, 14) }, "this", {
      makeId,
    });
    const added = plan.ops[1] as { event: RecurringEvent };
    expect(wallMinutesBetween(added.event.start, added.event.end)).toBe(30);
  });

  it("this and following → the master ends, a new master begins", () => {
    const occ = occurrenceOf(weekly, 2);
    const store = fakeStore([weekly]);
    applyPlan(
      store,
      editOccurrence(weekly, occ, { start: at(2026, 3, 2, 14) }, "following", {
        makeId,
      }),
    );
    const [head, tail] = store.all;
    expect(starts(head, between(2026, 2, 1, 2026, 5, 1))).toEqual([
      at(2026, 2, 9, 9),
      at(2026, 2, 16, 9),
    ]);
    expect(starts(tail, between(2026, 2, 1, 2026, 4, 1))).toEqual([
      at(2026, 3, 2, 14),
      at(2026, 3, 9, 14),
      at(2026, 3, 16, 14),
      at(2026, 3, 23, 14),
      at(2026, 3, 30, 14),
    ]);
    // no occurrence is lost or doubled at the seam
    expect(head.id).toBe("m1");
    expect(tail.id).toBe("new-1");
  });

  it("splits a COUNTed series without changing how many meetings exist", () => {
    const counted = standup("FREQ=WEEKLY;BYDAY=MO;COUNT=6");
    const store = fakeStore([counted]);
    applyPlan(
      store,
      editOccurrence(counted, occurrenceOf(counted, 4), {}, "following", { makeId }),
    );
    const total = store.all.flatMap((e) => starts(e, between(2026, 1, 1, 2027, 1, 1)));
    expect(total).toHaveLength(6);
    expect(new Set(total).size).toBe(6);
  });

  it("this and following, from the FIRST occurrence, is just 'all'", () => {
    const plan = editOccurrence(weekly, occurrenceOf(weekly, 0), { title: "X" }, "following", {
      makeId,
    });
    expect(plan.ops).toEqual([
      { type: "update", id: "m1", patch: { title: "X" } },
    ]);
    expect(plan.selectId).toBeUndefined();
  });

  it("all events → the master, untouched in time for a field edit", () => {
    expect(
      editOccurrence(weekly, occurrenceOf(weekly, 3), { color: "rose" }, "all").ops,
    ).toEqual([{ type: "update", id: "m1", patch: { color: "rose" } }]);
  });

  it("all events, moved in time, SHIFTS the master by the same delta", () => {
    const occ = occurrenceOf(weekly, 3); // Mon 2 Mar, 09:00
    const store = fakeStore([weekly]);
    applyPlan(
      store,
      // dragged 30 minutes later, on its own day
      editOccurrence(weekly, occ, { start: at(2026, 3, 2, 9, 30) }, "all"),
    );
    expect(store.all[0].start).toBe(at(2026, 2, 9, 9, 30));
    expect(store.all[0].end).toBe(at(2026, 2, 9, 10));
    // every occurrence moved, not just the dragged one
    expect(starts(store.all[0], between(2026, 2, 9, 2026, 3, 2))).toEqual([
      at(2026, 2, 9, 9, 30),
      at(2026, 2, 16, 9, 30),
      at(2026, 2, 23, 9, 30),
    ]);
  });

  it("shifts across days too — a drag can change the weekday", () => {
    const occ = occurrenceOf(weekly, 1); // Mon 16 Feb
    const plan = editOccurrence(weekly, occ, { start: at(2026, 2, 18, 9) }, "all");
    expect(plan.ops[0]).toMatchObject({ patch: { start: at(2026, 2, 11, 9) } });
  });

  it("shifts an all-day series in whole days, keeping date-only instants", () => {
    const ooo = {
      id: "ooo",
      title: "OOO",
      color: "rose",
      allDay: true,
      rrule: "FREQ=WEEKLY;BYDAY=TH",
      start: dayOf(2026, 2, 12),
      end: dayOf(2026, 2, 14),
    } as RecurringEvent;
    const occ = occurrenceOf(ooo, 2); // Thu 26 Feb
    const plan = editOccurrence(ooo, occ, { start: dayOf(2026, 2, 27) }, "all");
    expect(plan.ops[0]).toMatchObject({
      patch: { start: dayOf(2026, 2, 13), end: dayOf(2026, 2, 15) },
    });
  });
});
