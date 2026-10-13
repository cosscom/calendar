import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAY_END_HOUR,
  HOUR_HEIGHT,
  addDays,
  clampMinutes,
  columnOfDate,
  dateOnlyAfter,
  dateOnlyAt,
  daysBetween,
  formatDaySpan,
  formatMinutes,
  formatRange,
  instantAt,
  instantPlus,
  isDateOnly,
  minutesOfDate,
  minutesToPx,
  parseInstant,
  pxToMinutes,
  resolveView,
  snapMinutes,
  startOfLocalDay,
  toDateOnlyString,
  wallMinutesBetween,
} from "./calendar-types";

/**
 * All dates are built with the local-time `Date(y, m, d)` constructor, which
 * is what `resolveView` itself works in — so these assertions hold in any
 * timezone. `todayIndex` is the one clock-dependent field; it gets fake timers.
 */
const localDate = (y: number, m: number, d: number) => new Date(y, m - 1, d);

/** Column indices for the assertions below; weekdays are read off dates. */
const WED = 2;

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

describe("resolveView", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("week view spans the Monday-aligned week containing the date", () => {
    // Wed 11 Feb 2026
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(v.dayCount).toBe(7);
    expect(v.days.map(iso)).toEqual([
      "2026-02-09", // Mon
      "2026-02-10",
      "2026-02-11",
      "2026-02-12",
      "2026-02-13",
      "2026-02-14",
      "2026-02-15", // Sun
    ]);
    expect(v.namesShort[0]).toBe("Mon");
  });

  it("week view with weekStartsOn=0 starts on Sunday", () => {
    const v = resolveView("week", 0, localDate(2026, 2, 11));
    expect(v.days.map(iso)[0]).toBe("2026-02-08"); // Sun
    expect(v.days.map(iso)[6]).toBe("2026-02-14"); // Sat
    // The column labels come from the real dates, not a canonical list —
    // this is what made the announced day right in a Sunday-start week.
    expect(v.namesShort).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
  });

  it("workweek always contains Monday through Friday, even with a Sunday week start", () => {
    const v = resolveView("workweek", 0, localDate(2026, 2, 11));
    expect(v.days.map(iso)).toEqual([
      "2026-02-09",
      "2026-02-10",
      "2026-02-11",
      "2026-02-12",
      "2026-02-13",
    ]);
    expect(resolveView("workweek", 6, localDate(2026, 2, 14)).days.map(iso)).toEqual(v.days.map(iso));
  });

  it("week view anchored on the week-start day does not jump back a week", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 9)); // Monday
    expect(iso(v.days[0])).toBe("2026-02-09");
  });

  it("week view with weekStartsOn=6 (Saturday) wraps correctly", () => {
    const v = resolveView("week", 6, localDate(2026, 2, 11)); // Wed
    expect(iso(v.days[0])).toBe("2026-02-07"); // previous Saturday
    expect(v.namesShort[0]).toBe("Sat");
    expect(v.namesShort[6]).toBe("Fri");
  });

  it("day view is a single full-width column for the given date", () => {
    const v = resolveView("day", 1, localDate(2026, 2, 11));
    expect(v.dayCount).toBe(1);
    expect(v.days.map(iso)).toEqual(["2026-02-11"]);
    expect(v.namesShort).toEqual(["Wed"]);
  });

  it("n-day view starts at the given date and clamps n to 2–14", () => {
    const anchor = localDate(2026, 2, 11);
    expect(resolveView(3, 1, anchor).days.map(iso)).toEqual([
      "2026-02-11",
      "2026-02-12",
      "2026-02-13",
    ]);
    expect(resolveView(1, 1, anchor).dayCount).toBe(2); // clamped up
    expect(resolveView(99, 1, anchor).dayCount).toBe(14); // clamped down
    expect(resolveView(3.4, 1, anchor).dayCount).toBe(3); // rounded
    // the old ceiling was 7 — Notion's own menu goes to 9, so 8 and 9 have
    // to survive the clamp untouched
    expect(resolveView(8, 1, anchor).dayCount).toBe(8);
    expect(resolveView(9, 1, anchor).days.map(iso)).toEqual([
      "2026-02-11",
      "2026-02-12",
      "2026-02-13",
      "2026-02-14",
      "2026-02-15",
      "2026-02-16",
      "2026-02-17",
      "2026-02-18",
      "2026-02-19",
    ]);
  });

  it("rolls over month and year boundaries", () => {
    expect(resolveView(3, 1, localDate(2025, 12, 30)).days.map(iso)).toEqual([
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
    ]);
    // Leap day: 2028 is a leap year.
    expect(resolveView(2, 1, localDate(2028, 2, 28)).days.map(iso)).toEqual([
      "2028-02-28",
      "2028-02-29",
    ]);
  });

  it("columns are consecutive calendar days in every view", () => {
    for (const [view, startsOn] of [
      ["week", 1],
      ["week", 0],
      [4, 1],
      ["day", 1],
    ] as const) {
      const v = resolveView(view, startsOn, localDate(2026, 2, 11));
      expect(v.days).toHaveLength(v.dayCount);
      v.days.forEach((d, col) => {
        expect(columnOfDate(v, d)).toBe(col);
        expect(daysBetween(v.days[0], d)).toBe(col);
        expect(d.getHours()).toBe(0);
      });
    }
  });

  it("labels come from the real dates in en-US", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(v.namesShort).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(v.namesLong[0]).toBe("Monday");
    expect(v.namesLong[6]).toBe("Sunday");
  });

  it("todayIndex marks the column holding the current date, or -1", () => {
    vi.useFakeTimers();
    // Midday, so the assertion can't be flipped by a midnight rollover.
    vi.setSystemTime(new Date(2026, 1, 11, 12, 0, 0));

    expect(resolveView("week", 1, localDate(2026, 2, 11)).todayIndex).toBe(WED);
    expect(resolveView("day", 1, localDate(2026, 2, 11)).todayIndex).toBe(0);
    // A week that doesn't contain "today".
    expect(resolveView("week", 1, localDate(2026, 3, 11)).todayIndex).toBe(-1);
  });

  it("defaults to a 7-column Monday week around now", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 11, 12, 0, 0));
    const v = resolveView();
    expect(v.dayCount).toBe(7);
    expect(v.namesShort[0]).toBe("Mon");
    expect(v.todayIndex).toBe(WED);
  });

  it("normalises the anchor to midnight without mutating the caller's date", () => {
    const input = new Date(2026, 1, 11, 23, 45, 12, 500);
    const v = resolveView("day", 1, input);
    expect(v.days[0].getHours()).toBe(0);
    expect(v.days[0].getMinutes()).toBe(0);
    expect(input.getHours()).toBe(23); // untouched
  });
});

describe("px ↔ minutes", () => {
  it("converts using HOUR_HEIGHT", () => {
    expect(minutesToPx(60)).toBe(HOUR_HEIGHT);
    expect(minutesToPx(0)).toBe(0);
    expect(minutesToPx(30)).toBe(HOUR_HEIGHT / 2);
    expect(pxToMinutes(HOUR_HEIGHT)).toBe(60);
  });

  it("round-trips at snap-sized granularities", () => {
    for (const min of [0, 5, 15, 30, 45, 60, 495, 1439, 1440])
      expect(pxToMinutes(minutesToPx(min))).toBeCloseTo(min, 10);
    for (const px of [0, 1, 16, 64, 137.5, 1536])
      expect(minutesToPx(pxToMinutes(px))).toBeCloseTo(px, 10);
  });

  it("maps the full day to the canvas height", () => {
    expect(minutesToPx(DAY_END_HOUR * 60)).toBe(24 * HOUR_HEIGHT);
  });
});

describe("snapMinutes", () => {
  it("snaps to the nearest multiple of the step", () => {
    expect(snapMinutes(0, 15)).toBe(0);
    expect(snapMinutes(7, 15)).toBe(0); // rounds down to the slot boundary
    expect(snapMinutes(8, 15)).toBe(15);
    expect(snapMinutes(22, 15)).toBe(15);
    expect(snapMinutes(23, 15)).toBe(30);
    expect(snapMinutes(542, 5)).toBe(540);
    expect(snapMinutes(543, 5)).toBe(545);
  });

  it("rounds exact halves upward (JS Math.round semantics)", () => {
    expect(snapMinutes(7.5, 15)).toBe(15);
    expect(snapMinutes(22.5, 15)).toBe(30);
  });

  it("leaves already-snapped values alone", () => {
    for (const m of [0, 15, 30, 900, 1440]) expect(snapMinutes(m, 15)).toBe(m);
  });
});

describe("clampMinutes", () => {
  it("clamps to the [0, 1440] day window", () => {
    expect(clampMinutes(-1)).toBe(0);
    expect(clampMinutes(-9999)).toBe(0);
    expect(clampMinutes(0)).toBe(0);
    expect(clampMinutes(720)).toBe(720);
    expect(clampMinutes(1440)).toBe(1440);
    expect(clampMinutes(1441)).toBe(1440);
  });
});

describe("formatMinutes", () => {
  it("formats midnight and noon as 12", () => {
    expect(formatMinutes(0)).toBe("12 AM");
    expect(formatMinutes(12 * 60)).toBe("12 PM");
  });

  it("formats the 12:xx AM/PM boundaries", () => {
    expect(formatMinutes(1)).toBe("12:01 AM");
    expect(formatMinutes(59)).toBe("12:59 AM");
    expect(formatMinutes(60)).toBe("1 AM");
    expect(formatMinutes(11 * 60 + 59)).toBe("11:59 AM");
    expect(formatMinutes(12 * 60 + 1)).toBe("12:01 PM");
    expect(formatMinutes(13 * 60)).toBe("1 PM");
    expect(formatMinutes(23 * 60 + 59)).toBe("11:59 PM");
  });

  it("zero-pads minutes and drops them on the hour", () => {
    expect(formatMinutes(9 * 60 + 5)).toBe("9:05 AM");
    expect(formatMinutes(9 * 60)).toBe("9 AM");
  });

  it("wraps end-of-day 1440 back to 12 AM", () => {
    // Documents current behaviour: an event ending at midnight reads "12 AM",
    // not "12 AM (next day)".
    expect(formatMinutes(1440)).toBe("12 AM");
    expect(formatMinutes(1441)).toBe("12:01 AM");
  });
});

describe("formatRange", () => {
  it("joins both ends with an en dash", () => {
    expect(formatRange(9 * 60, 9 * 60 + 30)).toBe("9 AM – 9:30 AM");
    expect(formatRange(11 * 60 + 30, 13 * 60)).toBe("11:30 AM – 1 PM");
    expect(formatRange(23 * 60, 1440)).toBe("11 PM – 12 AM");
  });
});

describe("formatDaySpan", () => {
  it("renders a single short day name", () => {
    expect(formatDaySpan(0, 0)).toBe("Mon");
    expect(formatDaySpan(6, 6)).toBe("Sun");
  });

  it("renders multi-day spans with an en dash", () => {
    expect(formatDaySpan(3, 4)).toBe("Thu – Fri");
    expect(formatDaySpan(0, 6)).toBe("Mon – Sun");
  });

  it("names columns from the view, not a canonical Monday-first list", () => {
    // The a11y bug real dates fixed: column 0 of a Sunday-start week is
    // Sunday, and the old canonical list announced it as Monday.
    const v = resolveView("week", 0, localDate(2026, 2, 11));
    expect(formatDaySpan(0, 1, v.namesShort)).toBe("Sun – Mon");
    expect(formatDaySpan(0, 0, v.namesShort)).toBe("Sun");
    expect(formatDaySpan(0, 0)).toBe("Mon"); // …the fallback still says Mon
  });

  it("falls back to a column number when a name is missing", () => {
    expect(formatDaySpan(0, 2, ["Wed"])).toBe("Wed – Day 3");
  });
});

/* ────────────────────────────────────────────────────────────────────
   Instants.

   Same discipline as the suite above: every date is built with the local
   `Date(y, m, d, …)` constructor and every assertion is phrased against
   local wall-clock fields, so these pass in any timezone. The DST cases
   deliberately compare two pieces of local field arithmetic rather than a
   literal offset string — the literal would only be right in one zone.
   ──────────────────────────────────────────────────────────────────── */

/** Local wall-clock arithmetic: midnight on that day plus `min` minutes. */
const localMinutes = (y: number, m: number, d: number, min: number) => {
  const out = new Date(y, m - 1, d);
  out.setMinutes(out.getMinutes() + min);
  return out;
};

/** Days that carry a DST transition in *some* widely-used timezone. */
const DST_DAYS: [number, number, number][] = [
  [2026, 3, 8], // US spring forward
  [2026, 3, 29], // EU spring forward
  [2026, 4, 5], // AU / Chile
  [2026, 10, 4], // AU spring forward
  [2026, 10, 25], // EU fall back
  [2026, 11, 1], // US fall back
];

describe("isDateOnly", () => {
  it("accepts a bare calendar day", () => {
    expect(isDateOnly("2026-02-11")).toBe(true);
    expect(isDateOnly("0001-01-01")).toBe(true);
  });

  it("rejects anything carrying a time", () => {
    expect(isDateOnly("2026-02-11T09:00:00Z")).toBe(false);
    expect(isDateOnly("2026-02-11T09:00:00+01:00")).toBe(false);
    expect(isDateOnly("2026-02-11T00:00:00")).toBe(false);
  });

  it("rejects loose or partial shapes", () => {
    for (const s of ["2026-2-11", "2026-02", "26-02-11", "", "not a date"])
      expect(isDateOnly(s)).toBe(false);
  });
});

describe("parseInstant", () => {
  it("reads a date-only value as LOCAL midnight, not UTC midnight", () => {
    expect(parseInstant("2026-02-11")).toBe(new Date(2026, 1, 11).getTime());
    // The bug this exists to prevent: Date.parse would say UTC.
    expect(parseInstant("2026-02-11")).toBe(
      startOfLocalDay(new Date(2026, 1, 11, 23, 59)).getTime(),
    );
  });

  it("honours an explicit offset", () => {
    expect(parseInstant("2026-02-11T09:00:00Z")).toBe(
      Date.UTC(2026, 1, 11, 9, 0, 0),
    );
    expect(parseInstant("2026-02-11T10:00:00+01:00")).toBe(
      Date.UTC(2026, 1, 11, 9, 0, 0),
    );
    expect(parseInstant("2026-02-11T04:00:00-05:00")).toBe(
      Date.UTC(2026, 1, 11, 9, 0, 0),
    );
  });

  it("reads an offset-less datetime as local time", () => {
    expect(parseInstant("2026-02-11T09:30:00")).toBe(
      new Date(2026, 1, 11, 9, 30).getTime(),
    );
  });

  it("returns NaN for junk", () => {
    for (const s of ["", "tomorrow", "2026-02-11T99:99:99Z"])
      expect(Number.isNaN(parseInstant(s))).toBe(true);
  });

  it("treats the date-only pattern as a shape check, not a validity check", () => {
    // Documenting, not endorsing. `isDateOnly` matches the SHAPE; an
    // out-of-range component then rolls over the way `new Date(y, m, d)`
    // does, rather than being rejected. Everything the calendar feeds this
    // came out of `dateOnlyAt`/`instantAt`, so the case never arises in
    // practice — but a hand-written payload should not surprise anyone.
    expect(isDateOnly("2026-13-40")).toBe(true);
    expect(parseInstant("2026-13-40")).toBe(new Date(2027, 1, 9).getTime());
  });

  it("round-trips a date-only value through toDateOnlyString", () => {
    for (const s of ["2026-01-01", "2026-12-31", "2028-02-29", "2026-11-01"])
      expect(toDateOnlyString(new Date(parseInstant(s)))).toBe(s);
  });
});

describe("toDateOnlyString", () => {
  it("zero-pads month and day", () => {
    expect(toDateOnlyString(new Date(2026, 0, 3))).toBe("2026-01-03");
    expect(toDateOnlyString(new Date(2026, 10, 30))).toBe("2026-11-30");
  });

  it("uses the LOCAL day, whatever the time of day", () => {
    expect(toDateOnlyString(new Date(2026, 1, 11, 0, 0, 0))).toBe("2026-02-11");
    expect(toDateOnlyString(new Date(2026, 1, 11, 23, 59, 59))).toBe(
      "2026-02-11",
    );
  });

  it("handles leap day and year ends", () => {
    expect(toDateOnlyString(new Date(2028, 1, 29))).toBe("2028-02-29");
    expect(toDateOnlyString(new Date(2025, 11, 31))).toBe("2025-12-31");
    expect(toDateOnlyString(new Date(2026, 0, 1))).toBe("2026-01-01");
  });
});

describe("startOfLocalDay", () => {
  it("zeroes the clock without mutating the input", () => {
    const input = new Date(2026, 1, 11, 23, 45, 12, 500);
    const out = startOfLocalDay(input);
    expect(out.getFullYear()).toBe(2026);
    expect(out.getMonth()).toBe(1);
    expect(out.getDate()).toBe(11);
    expect(out.getMinutes()).toBe(0);
    expect(out.getSeconds()).toBe(0);
    expect(out.getMilliseconds()).toBe(0);
    expect(input.getHours()).toBe(23); // untouched
  });

  it("is idempotent", () => {
    const once = startOfLocalDay(new Date(2026, 1, 11, 13, 0));
    expect(startOfLocalDay(once).getTime()).toBe(once.getTime());
  });

  it("stays on the same calendar day across a DST transition", () => {
    for (const [y, m, d] of DST_DAYS)
      expect(toDateOnlyString(startOfLocalDay(new Date(y, m - 1, d, 12)))).toBe(
        `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      );
  });
});

describe("addDays", () => {
  it("steps forward and backward without mutating", () => {
    const input = new Date(2026, 1, 11);
    expect(toDateOnlyString(addDays(input, 1))).toBe("2026-02-12");
    expect(toDateOnlyString(addDays(input, -1))).toBe("2026-02-10");
    expect(toDateOnlyString(addDays(input, 0))).toBe("2026-02-11");
    expect(toDateOnlyString(input)).toBe("2026-02-11");
  });

  it("rolls month and year boundaries", () => {
    expect(toDateOnlyString(addDays(new Date(2025, 11, 31), 1))).toBe(
      "2026-01-01",
    );
    expect(toDateOnlyString(addDays(new Date(2026, 0, 1), -1))).toBe(
      "2025-12-31",
    );
    expect(toDateOnlyString(addDays(new Date(2026, 0, 31), 1))).toBe(
      "2026-02-01",
    );
  });

  it("handles leap and non-leap Februaries", () => {
    expect(toDateOnlyString(addDays(new Date(2028, 1, 28), 1))).toBe(
      "2028-02-29",
    );
    expect(toDateOnlyString(addDays(new Date(2028, 1, 29), 1))).toBe(
      "2028-03-01",
    );
    expect(toDateOnlyString(addDays(new Date(2026, 1, 28), 1))).toBe(
      "2026-03-01",
    );
    // A whole leap year is 366 days.
    expect(toDateOnlyString(addDays(new Date(2028, 0, 1), 366))).toBe(
      "2029-01-01",
    );
  });

  it("crosses DST as a calendar step, not a 24-hour step", () => {
    for (const [y, m, d] of DST_DAYS) {
      const next = addDays(new Date(y, m - 1, d), 1);
      expect(next.getDate()).toBe(new Date(y, m - 1, d + 1).getDate());
      expect(next.getHours()).toBe(0);
    }
  });

  it("composes with itself", () => {
    const start = new Date(2026, 1, 26);
    let d = start;
    for (let i = 0; i < 10; i++) d = addDays(d, 1);
    expect(toDateOnlyString(d)).toBe(toDateOnlyString(addDays(start, 10)));
    expect(toDateOnlyString(d)).toBe("2026-03-08");
  });
});

describe("minutesOfDate", () => {
  it("counts minutes from local midnight", () => {
    expect(minutesOfDate(new Date(2026, 1, 11, 0, 0))).toBe(0);
    expect(minutesOfDate(new Date(2026, 1, 11, 9, 30))).toBe(9 * 60 + 30);
    expect(minutesOfDate(new Date(2026, 1, 11, 23, 59))).toBe(1439);
  });

  it("drops seconds and milliseconds rather than rounding", () => {
    expect(minutesOfDate(new Date(2026, 1, 11, 9, 30, 59, 999))).toBe(
      9 * 60 + 30,
    );
  });

  it("is the inverse of adding minutes to midnight", () => {
    for (const min of [0, 15, 495, 720, 1439])
      expect(minutesOfDate(localMinutes(2026, 2, 11, min))).toBe(min);
  });
});

describe("columnOfDate", () => {
  it("finds the column holding a date, ignoring the time of day", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(columnOfDate(v, localDate(2026, 2, 9))).toBe(0);
    expect(columnOfDate(v, new Date(2026, 1, 11, 23, 59))).toBe(2);
    expect(columnOfDate(v, localDate(2026, 2, 15))).toBe(6);
  });

  it("returns -1 for a date outside the view", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(columnOfDate(v, localDate(2026, 2, 8))).toBe(-1);
    expect(columnOfDate(v, localDate(2026, 2, 16))).toBe(-1);
    expect(columnOfDate(v, localDate(2027, 2, 11))).toBe(-1); // same day, wrong year
  });

  it("finds every visible column, in any week start", () => {
    for (const startsOn of [0, 1, 6]) {
      const v = resolveView("week", startsOn, localDate(2026, 2, 11));
      v.days.forEach((d, col) => expect(columnOfDate(v, d)).toBe(col));
    }
  });

  it("works for day and n-day views", () => {
    const day = resolveView("day", 1, localDate(2026, 2, 11));
    expect(columnOfDate(day, localDate(2026, 2, 11))).toBe(0);
    expect(columnOfDate(day, localDate(2026, 2, 12))).toBe(-1);

    const three = resolveView(3, 1, localDate(2025, 12, 30));
    expect(columnOfDate(three, localDate(2026, 1, 1))).toBe(2); // across new year
  });
});

describe("dateOnlyAt", () => {
  it("returns the calendar day of a visible column", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(dateOnlyAt(v, 0)).toBe("2026-02-09");
    expect(dateOnlyAt(v, 6)).toBe("2026-02-15");
  });

  it("clamps an out-of-range column into the view", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(dateOnlyAt(v, -3)).toBe("2026-02-09");
    expect(dateOnlyAt(v, 99)).toBe("2026-02-15");
    const day = resolveView("day", 1, localDate(2026, 2, 11));
    expect(dateOnlyAt(day, 4)).toBe("2026-02-11");
  });

  it("round-trips through columnOfDate", () => {
    const v = resolveView(4, 1, localDate(2028, 2, 27)); // over the leap day
    expect(v.days.map(iso)).toEqual([
      "2028-02-27",
      "2028-02-28",
      "2028-02-29",
      "2028-03-01",
    ]);
    for (let col = 0; col < v.dayCount; col++)
      expect(columnOfDate(v, new Date(parseInstant(dateOnlyAt(v, col))))).toBe(
        col,
      );
  });
});

describe("instantAt", () => {
  const week = () => resolveView("week", 1, localDate(2026, 2, 11));

  it("emits RFC 3339 with a zone designator", () => {
    const s = instantAt(week(), 2, 9 * 60 + 30);
    expect(s).toMatch(/^2026-02-11T09:30:00(Z|[+-]\d{2}:\d{2})$/);
  });

  it("places the minute on the column's real date", () => {
    const v = week();
    expect(instantAt(v, 0, 0)).toMatch(/^2026-02-09T00:00:00/);
    expect(instantAt(v, 6, 23 * 60 + 59)).toMatch(/^2026-02-15T23:59:00/);
  });

  it("parses back to the same local wall-clock time", () => {
    const v = week();
    for (const [col, min] of [
      [0, 0],
      [2, 9 * 60 + 30],
      [6, 1439],
    ] as const)
      expect(parseInstant(instantAt(v, col, min))).toBe(
        localMinutes(2026, 2, 9 + col, min).getTime(),
      );
  });

  it("rolls past midnight: 1440 is the next day", () => {
    const v = week();
    expect(instantAt(v, 0, 1440)).toMatch(/^2026-02-10T00:00:00/);
    expect(instantAt(v, 0, 1500)).toMatch(/^2026-02-10T01:00:00/);
    // and backwards, for symmetry
    expect(instantAt(v, 0, -60)).toMatch(/^2026-02-08T23:00:00/);
  });

  it("rolls over month, year and leap-day boundaries", () => {
    const dec = resolveView(3, 1, localDate(2025, 12, 30));
    expect(instantAt(dec, 2, 12 * 60)).toMatch(/^2026-01-01T12:00:00/);
    expect(instantAt(dec, 1, 1440)).toMatch(/^2026-01-01T00:00:00/);

    const feb = resolveView(2, 1, localDate(2028, 2, 28));
    expect(instantAt(feb, 0, 1440)).toMatch(/^2028-02-29T00:00:00/);
    expect(instantAt(feb, 1, 1440)).toMatch(/^2028-03-01T00:00:00/);
  });

  it("clamps an out-of-range column", () => {
    const v = week();
    expect(instantAt(v, -1, 0)).toBe(instantAt(v, 0, 0));
    expect(instantAt(v, 42, 0)).toBe(instantAt(v, 6, 0));
  });

  it("rounds fractional minutes", () => {
    const v = week();
    expect(instantAt(v, 0, 90.4)).toMatch(/^2026-02-09T01:30:00/);
    expect(instantAt(v, 0, 90.6)).toMatch(/^2026-02-09T01:31:00/);
  });

  it("is wall-clock arithmetic across every DST transition", () => {
    // Whatever the local zone does on these days, the instant must agree
    // with the same local field arithmetic — that IS the contract.
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (const min of [0, 60, 120, 150, 180, 720, 1439, 1440]) {
        expect(parseInstant(instantAt(v, 0, min))).toBe(
          localMinutes(y, m, d, min).getTime(),
        );
      }
    }
  });

  it("carries the offset in force at that moment, not at midnight", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (const min of [0, 120, 180, 1380]) {
        const s = instantAt(v, 0, min);
        const at = localMinutes(y, m, d, min);
        const off = -at.getTimezoneOffset();
        const zone =
          off === 0
            ? "Z"
            : `${off < 0 ? "-" : "+"}${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")}`;
        expect(s.endsWith(zone)).toBe(true);
        // …and the whole string still parses to that exact moment
        expect(parseInstant(s)).toBe(at.getTime());
      }
    }
  });

  it("a DST day still spans exactly one calendar day", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      expect(instantAt(v, 0, 0).slice(0, 10)).toBe(dateOnlyAt(v, 0));
      expect(instantAt(v, 0, 1440).slice(0, 10)).toBe(
        toDateOnlyString(addDays(new Date(y, m - 1, d), 1)),
      );
    }
  });
});

describe("daysBetween", () => {
  it("counts whole local calendar days, signed", () => {
    expect(daysBetween(localDate(2026, 2, 11), localDate(2026, 2, 11))).toBe(0);
    expect(daysBetween(localDate(2026, 2, 11), localDate(2026, 2, 12))).toBe(1);
    expect(daysBetween(localDate(2026, 2, 12), localDate(2026, 2, 11))).toBe(-1);
    expect(daysBetween(localDate(2025, 12, 30), localDate(2026, 1, 2))).toBe(3);
  });

  it("ignores the time of day on either end", () => {
    expect(
      daysBetween(new Date(2026, 1, 11, 23, 59), new Date(2026, 1, 12, 0, 1)),
    ).toBe(1);
  });

  it("counts a DST day as one day, not 23 or 25 hours", () => {
    for (const [y, m, d] of DST_DAYS) {
      const day = new Date(y, m - 1, d);
      expect(daysBetween(day, addDays(day, 1))).toBe(1);
      expect(daysBetween(addDays(day, -1), addDays(day, 1))).toBe(2);
    }
  });
});

describe("wallMinutesBetween", () => {
  const week = () => resolveView("week", 1, localDate(2026, 2, 11));

  it("measures a same-day duration", () => {
    const v = week();
    expect(
      wallMinutesBetween(instantAt(v, 0, 9 * 60), instantAt(v, 0, 10 * 60)),
    ).toBe(60);
    expect(
      wallMinutesBetween(instantAt(v, 0, 9 * 60), instantAt(v, 0, 9 * 60)),
    ).toBe(0);
  });

  it("measures across midnight and across days", () => {
    const v = week();
    expect(
      wallMinutesBetween(instantAt(v, 0, 23 * 60), instantAt(v, 0, 1440 + 120)),
    ).toBe(180);
    expect(wallMinutesBetween(instantAt(v, 0, 540), instantAt(v, 3, 540))).toBe(
      3 * 1440,
    );
  });

  it("is negative when the end precedes the start", () => {
    const v = week();
    expect(
      wallMinutesBetween(instantAt(v, 2, 10 * 60), instantAt(v, 2, 9 * 60)),
    ).toBe(-60);
  });

  it("counts date-only instants as whole days", () => {
    const v = week();
    expect(wallMinutesBetween(dateOnlyAt(v, 0), dateOnlyAfter(v, 1))).toBe(
      2 * 1440,
    );
  });

  it("returns 0 rather than NaN for junk", () => {
    expect(wallMinutesBetween("nope", "2026-02-11")).toBe(0);
    expect(wallMinutesBetween("2026-02-11", "nope")).toBe(0);
  });

  it("is WALL-CLOCK, not elapsed: a DST day is still 1440 minutes long", () => {
    // The whole reason this function exists. On a transition day the
    // ELAPSED milliseconds from midnight to midnight are 23 or 25 hours;
    // the calendar's answer is always one day.
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      const start = instantAt(v, 0, 0);
      const end = instantAt(v, 0, 1440);
      expect(wallMinutesBetween(start, end)).toBe(1440);
      // …and this is the number a naive `end - start` would have produced
      const elapsed = (parseInstant(end) - parseInstant(start)) / 60_000;
      // sanity: a real transition. Almost every zone shifts a full hour, but
      // Lord Howe Island shifts THIRTY minutes — the only such zone on earth,
      // and the reason this list can't just be [1380, 1500].
      if (elapsed !== 1440)
        expect([1380, 1410, 1470, 1500]).toContain(elapsed);
    }
  });

  it("keeps a 1h meeting 1h at any hour that isn't inside a spring-forward gap", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (const startMin of [9 * 60, 12 * 60, 18 * 60]) {
        expect(
          wallMinutesBetween(
            instantAt(v, 0, startMin),
            instantAt(v, 0, startMin + 60),
          ),
        ).toBe(60);
      }
    }
  });

  it("documents the gap: two steps from midnight can collapse or stretch", () => {
    // Not a bug to fix here — `Date` itself normalises a time the clock
    // never showed. It IS the reason a commit must build its end with
    // `instantPlus` (step from the start) rather than a second `instantAt`.
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      const measured = wallMinutesBetween(
        instantAt(v, 0, 60),
        instantAt(v, 0, 120),
      );
      // 60 with no transition here; 120 where 02:00 is skipped; 0 where
      // 01:00 is (Europe/London springs forward at 01:00, so both land 02:00).
      // 90 is Lord Howe's 30-minute spring-forward.
      expect([0, 60, 90, 120]).toContain(measured);
    }
  });
});

describe("instantPlus", () => {
  const week = () => resolveView("week", 1, localDate(2026, 2, 11));

  it("steps forward in wall-clock minutes", () => {
    const v = week();
    expect(instantPlus(instantAt(v, 0, 9 * 60), 60)).toBe(instantAt(v, 0, 600));
    expect(instantPlus(instantAt(v, 0, 9 * 60), 0)).toBe(instantAt(v, 0, 540));
  });

  it("steps backwards too", () => {
    const v = week();
    expect(instantPlus(instantAt(v, 1, 9 * 60), -90)).toBe(
      instantAt(v, 1, 7 * 60 + 30),
    );
  });

  it("rolls the date past midnight", () => {
    const v = week();
    expect(instantPlus(instantAt(v, 6, 23 * 60), 120)).toMatch(
      /^2026-02-16T01:00:00/,
    );
  });

  it("works from a date-only instant (local midnight)", () => {
    const v = week();
    expect(instantPlus(dateOnlyAt(v, 0), 9 * 60)).toBe(instantAt(v, 0, 540));
  });

  it("returns the input unchanged rather than emitting junk", () => {
    expect(instantPlus("not a date", 60)).toBe("not a date");
  });

  it("keeps duration exact at any hour that isn't across a transition", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (const startMin of [9 * 60, 12 * 60, 18 * 60]) {
        for (const duration of [30, 60, 90]) {
          const start = instantAt(v, 0, startMin);
          expect(wallMinutesBetween(start, instantPlus(start, duration))).toBe(
            duration,
          );
        }
      }
    }
  });

  it("NEVER destroys a duration, even starting inside a spring-forward gap", () => {
    // The rule the drag commits depend on. Building the end with a second
    // `instantAt` from column midnight can collapse a real meeting to zero
    // length — on a day where 01:00 doesn't exist, 01:00 and 02:00 normalise
    // to the same moment. Stepping from the materialised START cannot: the
    // gap is skipped once, so the event survives the drag.
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (const startMin of [0, 30, 60, 90, 120, 150, 540, 1380]) {
        for (const duration of [30, 60, 90, 1440]) {
          const start = instantAt(v, 0, startMin);
          const end = instantPlus(start, duration);
          const elapsed = (parseInstant(end) - parseInstant(start)) / 60_000;
          const wall = wallMinutesBetween(start, end);
          // an hour of slack in either direction IS the transition
          expect(elapsed).toBeGreaterThan(0);
          expect(Math.abs(elapsed - duration)).toBeLessThanOrEqual(60);
          expect(wall).toBeGreaterThan(0);
          expect(Math.abs(wall - duration)).toBeLessThanOrEqual(60);
        }
      }
    }
  });

  it("is strictly better than a second instantAt for a gap start", () => {
    // The same rule phrased as the regression: wherever the naive form
    // collapses to zero, this one still has an event.
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      for (let startMin = 0; startMin < 300; startMin += 30) {
        const start = instantAt(v, 0, startMin);
        const naive = instantAt(v, 0, startMin + 60);
        if (wallMinutesBetween(start, naive) !== 0) continue; // no gap here
        expect(
          wallMinutesBetween(start, instantPlus(start, 60)),
        ).toBeGreaterThan(0);
      }
    }
  });
});

describe("dateOnlyAfter", () => {
  it("returns the day after a visible column", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(dateOnlyAfter(v, 0)).toBe("2026-02-10");
    expect(dateOnlyAfter(v, 5)).toBe("2026-02-15");
  });

  it("goes PAST the last column — the whole reason it isn't dateOnlyAt(col+1)", () => {
    // `dateOnlyAt` clamps into the view, so an all-day event ending on the
    // last column would get an exclusive end equal to its own start and
    // render as a zero-length chip.
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    expect(dateOnlyAfter(v, 6)).toBe("2026-02-16"); // Monday of the next week
    expect(dateOnlyAt(v, 7)).toBe("2026-02-15"); // …clamped, as documented
    const day = resolveView("day", 1, localDate(2026, 2, 11));
    expect(dateOnlyAfter(day, 0)).toBe("2026-02-12");
  });

  it("rolls month, year and leap-day boundaries", () => {
    expect(dateOnlyAfter(resolveView("day", 1, localDate(2025, 12, 31)), 0)).toBe(
      "2026-01-01",
    );
    expect(dateOnlyAfter(resolveView("day", 1, localDate(2028, 2, 28)), 0)).toBe(
      "2028-02-29",
    );
  });

  it("is a calendar step across every DST transition", () => {
    for (const [y, m, d] of DST_DAYS) {
      const v = resolveView("day", 1, new Date(y, m - 1, d));
      expect(dateOnlyAfter(v, 0)).toBe(
        toDateOnlyString(addDays(new Date(y, m - 1, d), 1)),
      );
    }
  });

  it("an inclusive one-day span round-trips through the exclusive end", () => {
    // The +1 / -1 pair, checked end to end: commit with `dateOnlyAfter(col)`,
    // project back with `endCol - 1`, get the same column.
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    for (let col = 0; col < v.dayCount; col++) {
      const endExclusive = new Date(parseInstant(dateOnlyAfter(v, col)));
      expect(daysBetween(v.days[0], endExclusive) - 1).toBe(col);
    }
  });
});
