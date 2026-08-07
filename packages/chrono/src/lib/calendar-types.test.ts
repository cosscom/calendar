import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAY_END_HOUR,
  HOUR_HEIGHT,
  clampMinutes,
  eventEndDay,
  formatDaySpan,
  formatMinutes,
  formatRange,
  minutesToPx,
  pxToMinutes,
  resolveView,
  snapMinutes,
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

