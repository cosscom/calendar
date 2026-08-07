import { describe, expect, it } from "vitest";
import {
  DEFAULT_COUNT,
  dateFromInputValue,
  defaultPartsFor,
  defaultUntilDate,
  forwardNth,
  monthlyModeOf,
  parseCount,
  parseInterval,
  setFreq,
  setMonthlyMode,
  toggleWeekday,
  untilInputValue,
} from "./rrule-builder";
import {
  isExpressible,
  parseRRule,
  serializeRRule,
  untilFromDate,
  type RRuleParts,
} from "../lib/rrule";

/**
 * The builder's state transitions, without rendering. Every assertion that
 * matters here is really one of two invariants:
 *
 *  - whatever a control produces is still `isExpressible`, so the UI it came
 *    from can show it again (no control can strand its own output on the
 *    read-only "Custom rule" chip)
 *  - `serializeRRule` never throws, which means COUNT and UNTIL never coexist
 */

/** Tue 2026-08-11 — the second Tuesday of its month. */
const TUE = new Date(2026, 7, 11);
/** Fri 2026-08-28 — the fourth *and* last Friday of August 2026. */
const LAST_FRI = new Date(2026, 7, 28);

const rule = (parts: RRuleParts) => serializeRRule(parts);

describe("forwardNth", () => {
  it("counts forward, never negative", () => {
    expect(forwardNth(new Date(2026, 7, 1))).toBe(1);
    expect(forwardNth(new Date(2026, 7, 7))).toBe(1);
    expect(forwardNth(new Date(2026, 7, 8))).toBe(2);
    expect(forwardNth(TUE)).toBe(2);
    expect(forwardNth(LAST_FRI)).toBe(4);
    expect(forwardNth(new Date(2026, 7, 31))).toBe(5);
  });
});

describe("defaultPartsFor", () => {
  it("opens on weekly, on the event's own weekday", () => {
    expect(rule(defaultPartsFor(TUE))).toBe("FREQ=WEEKLY;BYDAY=TU");
    expect(isExpressible(defaultPartsFor(TUE))).toBe(true);
  });
});

describe("setFreq", () => {
  it("rebuilds the by-parts from the anchor date", () => {
    const weekly = defaultPartsFor(TUE);
    expect(rule(setFreq(weekly, "DAILY", TUE))).toBe("FREQ=DAILY");
    expect(rule(setFreq(weekly, "MONTHLY", TUE))).toBe(
      "FREQ=MONTHLY;BYMONTHDAY=11",
    );
    expect(rule(setFreq(weekly, "YEARLY", TUE))).toBe(
      "FREQ=YEARLY;BYMONTH=8;BYMONTHDAY=11",
    );
  });

  it("keeps interval and the end condition across a switch", () => {
    const parts: RRuleParts = {
      freq: "WEEKLY",
      interval: 3,
      byDay: [{ weekday: "TU" }],
      count: 4,
    };
    expect(rule(setFreq(parts, "MONTHLY", TUE))).toBe(
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=11;COUNT=4",
    );
  });

  it("carries the monthly mode between monthly and yearly", () => {
    const nth = setMonthlyMode({ freq: "MONTHLY" }, "nth", TUE);
    expect(rule(setFreq(nth, "YEARLY", TUE))).toBe("FREQ=YEARLY;BYMONTH=8;BYDAY=2TU");
    const last = setMonthlyMode({ freq: "MONTHLY" }, "last", LAST_FRI);
    expect(rule(setFreq(last, "YEARLY", LAST_FRI))).toBe(
      "FREQ=YEARLY;BYMONTH=8;BYDAY=-1FR",
    );
  });

  it("drops the by-parts that don't belong to the new frequency", () => {
    const yearly = setFreq(defaultPartsFor(TUE), "YEARLY", TUE);
    const daily = setFreq(yearly, "DAILY", TUE);
    expect(daily.byMonth).toBeUndefined();
    expect(daily.byMonthDay).toBeUndefined();
    expect(daily.byDay).toBeUndefined();
  });

  it("is identity when the frequency is unchanged", () => {
    const weekly = defaultPartsFor(TUE);
    expect(setFreq(weekly, "WEEKLY", TUE)).toBe(weekly);
  });

  it("only ever produces rules the builder can show again", () => {
    const freqs = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
    for (const from of freqs) {
      for (const to of freqs) {
        const next = setFreq(setFreq(defaultPartsFor(TUE), from, TUE), to, TUE);
        expect(isExpressible(next), `${from} → ${to}`).toBe(true);
      }
    }
  });
});

describe("monthly modes", () => {
  it("round-trips each mode through monthlyModeOf", () => {
    for (const mode of ["day", "nth", "last"] as const) {
      const parts = setMonthlyMode({ freq: "MONTHLY" }, mode, TUE);
      expect(monthlyModeOf(parts)).toBe(mode);
      expect(isExpressible(parts)).toBe(true);
    }
  });

  it("spells the nth form as an ordinal BYDAY, never BYSETPOS", () => {
    expect(rule(setMonthlyMode({ freq: "MONTHLY" }, "nth", TUE))).toBe(
      "FREQ=MONTHLY;BYDAY=2TU",
    );
    expect(rule(setMonthlyMode({ freq: "MONTHLY" }, "last", LAST_FRI))).toBe(
      "FREQ=MONTHLY;BYDAY=-1FR",
    );
  });

  it("preserves BYMONTH so the yearly page keeps its month", () => {
    const yearly = setFreq(defaultPartsFor(TUE), "YEARLY", TUE);
    const withMonth = { ...yearly, byMonth: [3] };
    expect(setMonthlyMode(withMonth, "nth", TUE).byMonth).toEqual([3]);
  });

  it("swaps cleanly: day mode clears BYDAY, nth mode clears BYMONTHDAY", () => {
    const day = setMonthlyMode({ freq: "MONTHLY" }, "day", TUE);
    expect(day.byDay).toBeUndefined();
    const nth = setMonthlyMode(day, "nth", TUE);
    expect(nth.byMonthDay).toBeUndefined();
  });

  it("reads BYSETPOS as a position too (the other spelling in the wild)", () => {
    const parts = parseRRule("FREQ=MONTHLY;BYDAY=TU;BYSETPOS=-1");
    expect(parts && monthlyModeOf(parts)).toBe("last");
  });
});

describe("toggleWeekday", () => {
  it("adds and removes days", () => {
    const one = defaultPartsFor(TUE);
    const two = toggleWeekday(one, "TH");
    expect(rule(two)).toBe("FREQ=WEEKLY;BYDAY=TU,TH");
    expect(rule(toggleWeekday(two, "TU"))).toBe("FREQ=WEEKLY;BYDAY=TH");
  });

  it("refuses to empty the row", () => {
    const one = defaultPartsFor(TUE);
    expect(toggleWeekday(one, "TU")).toBe(one);
  });

  it("stays expressible with every day lit", () => {
    let parts = defaultPartsFor(TUE);
    for (const w of ["SU", "MO", "WE", "TH", "FR", "SA"] as const) {
      parts = toggleWeekday(parts, w);
    }
    expect(isExpressible(parts)).toBe(true);
    expect(rule(parts)).toBe("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU");
  });
});

describe("number fields", () => {
  it("accepts 1–999 and nothing else", () => {
    expect(parseInterval("1")).toBe(1);
    expect(parseInterval(" 12 ")).toBe(12);
    expect(parseInterval("999")).toBe(999);
    expect(parseInterval("0")).toBeNull();
    expect(parseInterval("1000")).toBeNull();
    expect(parseInterval("")).toBeNull();
    expect(parseInterval("-2")).toBeNull();
    expect(parseInterval("1.5")).toBeNull();
    expect(parseInterval("2e3")).toBeNull();
    expect(parseCount("10")).toBe(10);
  });

  it("has a default count the ends control can fall back to", () => {
    expect(DEFAULT_COUNT).toBeGreaterThan(1);
  });
});

describe("UNTIL plumbing", () => {
  it("defaults further out the rarer the frequency", () => {
    expect(defaultUntilDate(TUE, "DAILY")).toEqual(new Date(2026, 8, 11));
    expect(defaultUntilDate(TUE, "WEEKLY")).toEqual(new Date(2026, 10, 11));
    expect(defaultUntilDate(TUE, "MONTHLY")).toEqual(new Date(2027, 7, 11));
    expect(defaultUntilDate(TUE, "YEARLY")).toEqual(new Date(2031, 7, 11));
  });

  it("normalises the time of day away", () => {
    const noon = new Date(2026, 7, 11, 12, 34, 56);
    expect(defaultUntilDate(noon, "DAILY").getHours()).toBe(0);
  });

  it("round-trips a date input value without shifting the day", () => {
    const picked = dateFromInputValue("2026-12-12");
    expect(picked).toEqual(new Date(2026, 11, 12));
    const parts: RRuleParts = {
      freq: "WEEKLY",
      until: untilFromDate(picked as Date),
    };
    expect(untilInputValue(parts)).toBe("2026-12-12");
    expect(rule(parts)).toBe("FREQ=WEEKLY;UNTIL=20261212");
  });

  it("rejects partial input rather than inventing a date", () => {
    expect(dateFromInputValue("")).toBeNull();
    expect(dateFromInputValue("2026-12")).toBeNull();
    expect(dateFromInputValue("nope")).toBeNull();
  });

  it("has no input value when the rule has no UNTIL", () => {
    expect(untilInputValue({ freq: "DAILY" })).toBe("");
  });
});
