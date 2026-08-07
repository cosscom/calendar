import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAY_END_HOUR,
  HOUR_HEIGHT,
  addDays,
  clampMinutes,
  columnOfDate,
  dateOnlyAt,
  eventEndDay,
  formatDaySpan,
  formatMinutes,
  formatRange,
  instantAt,
  isDateOnly,
  minutesOfDate,
  minutesToPx,
  parseInstant,
  pxToMinutes,
  resolveView,
  snapMinutes,
  startOfLocalDay,
  toDateOnlyString,
} from "./calendar-types";

/**
 * All dates are built with the local-time `Date(y, m, d)` constructor, which
 * is what `resolveView` itself works in — so these assertions hold in any
 * timezone. `todayIndex` is the one clock-dependent field; it gets fake timers.
 */
const localDate = (y: number, m: number, d: number) => new Date(y, m - 1, d);

/** Mon 0 … Sun 6 — the canonical space `CalEvent.dayIndex` lives in. */
const MON = 0, TUE = 1, WED = 2, THU = 3, FRI = 4, SAT = 5, SUN = 6;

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
    expect(v.canonical).toEqual([MON, TUE, WED, THU, FRI, SAT, SUN]);
  });

  it("week view with weekStartsOn=0 starts on Sunday but keeps canonical days", () => {
    const v = resolveView("week", 0, localDate(2026, 2, 11));
    expect(v.days.map(iso)[0]).toBe("2026-02-08"); // Sun
    expect(v.days.map(iso)[6]).toBe("2026-02-14"); // Sat
    // Sunday is canonical 6 even though it renders in column 0.
    expect(v.canonical).toEqual([SUN, MON, TUE, WED, THU, FRI, SAT]);
    expect(v.columnOf(SUN)).toBe(0);
    expect(v.columnOf(MON)).toBe(1);
    expect(v.columnOf(SAT)).toBe(6);
  });

  it("week view anchored on the week-start day does not jump back a week", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 9)); // Monday
    expect(iso(v.days[0])).toBe("2026-02-09");
  });

  it("week view with weekStartsOn=6 (Saturday) wraps correctly", () => {
    const v = resolveView("week", 6, localDate(2026, 2, 11)); // Wed
    expect(iso(v.days[0])).toBe("2026-02-07"); // previous Saturday
    expect(v.canonical).toEqual([SAT, SUN, MON, TUE, WED, THU, FRI]);
  });

  it("day view is a single full-width column for the given date", () => {
    const v = resolveView("day", 1, localDate(2026, 2, 11));
    expect(v.dayCount).toBe(1);
    expect(v.days.map(iso)).toEqual(["2026-02-11"]);
    expect(v.canonical).toEqual([WED]);
    expect(v.columnOf(WED)).toBe(0);
    // Every other canonical day is off-screen.
    for (const d of [MON, TUE, THU, FRI, SAT, SUN])
      expect(v.columnOf(d)).toBe(-1);
  });

  it("n-day view starts at the given date and clamps n to 2–7", () => {
    const anchor = localDate(2026, 2, 11);
    expect(resolveView(3, 1, anchor).days.map(iso)).toEqual([
      "2026-02-11",
      "2026-02-12",
      "2026-02-13",
    ]);
    expect(resolveView(1, 1, anchor).dayCount).toBe(2); // clamped up
    expect(resolveView(99, 1, anchor).dayCount).toBe(7); // clamped down
    expect(resolveView(3.4, 1, anchor).dayCount).toBe(3); // rounded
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

  it("columnOf round-trips every visible column", () => {
    for (const [view, startsOn] of [
      ["week", 1],
      ["week", 0],
      [4, 1],
      ["day", 1],
    ] as const) {
      const v = resolveView(view, startsOn, localDate(2026, 2, 11));
      v.canonical.forEach((canon, col) => {
        expect(v.columnOf(canon)).toBe(col);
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
    expect(v.canonical[0]).toBe(MON);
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

describe("eventEndDay", () => {
  it("defaults to the start day", () => {
    expect(eventEndDay({ dayIndex: 3 })).toBe(3);
    expect(eventEndDay({ dayIndex: 3, endDayIndex: undefined })).toBe(3);
  });

  it("uses endDayIndex for spans", () => {
    expect(eventEndDay({ dayIndex: 3, endDayIndex: 5 })).toBe(5);
  });

  it("never returns an end before the start", () => {
    expect(eventEndDay({ dayIndex: 4, endDayIndex: 2 })).toBe(4);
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

  it("agrees with columnOf for every visible column, in any week start", () => {
    for (const startsOn of [0, 1, 6]) {
      const v = resolveView("week", startsOn, localDate(2026, 2, 11));
      v.days.forEach((d, col) => {
        expect(columnOfDate(v, d)).toBe(col);
        expect(v.columnOf(v.canonical[col])).toBe(col);
      });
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
