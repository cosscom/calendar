import { describe, expect, it } from "vitest";
import {
  buildYearGrid,
  densityBucket,
  densityByDay,
  densityFill,
  describeLoad,
  DENSITY_MIX,
  FULL_DAY_MINUTES,
  loadOn,
  weekdayColumns,
  type YearCell,
} from "./year-grid";
import {
  MONTH_WEEKS,
  resolveView,
  toDateOnlyString,
  type CalEvent,
} from "./calendar-types";
import { formatViewTitle, isoWeek, isoWeekYear, stepAnchor, todayAnchor } from "./navigation";

/* ── helpers ───────────────────────────────────────────────────────── */

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m, d, h, min);

/** An offset-qualified instant for a local wall time — what the store holds. */
const inst = (y: number, m: number, d: number, h = 0, min = 0) => {
  const dt = at(y, m, d, h, min);
  const off = -dt.getTimezoneOffset();
  const sign = off < 0 ? "-" : "+";
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const zone = off === 0 ? "Z" : `${sign}${p(off / 60)}:${p(Math.abs(off) % 60)}`;
  return `${toDateOnlyString(dt)}T${p(dt.getHours())}:${p(dt.getMinutes())}:00${zone}`;
};

const timed = (
  id: string,
  start: string,
  end: string,
  extra: Partial<CalEvent> = {},
): CalEvent =>
  ({ id, title: id, color: "blue", start, end, ...extra }) as CalEvent;

const allDay = (
  id: string,
  start: string,
  end: string,
  extra: Partial<CalEvent> = {},
): CalEvent =>
  ({ id, title: id, color: "blue", allDay: true, start, end, ...extra }) as CalEvent;

const flat = (weeks: YearCell[][]) => weeks.flat();
const real = (weeks: YearCell[][]) => flat(weeks).filter((c): c is Date => !!c);

/* ── the grid ──────────────────────────────────────────────────────── */

describe("buildYearGrid", () => {
  it("returns twelve months of six 7-cell rows", () => {
    const grid = buildYearGrid(2026);
    expect(grid).toHaveLength(12);
    for (const m of grid) {
      expect(m.weeks).toHaveLength(MONTH_WEEKS);
      for (const row of m.weeks) expect(row).toHaveLength(7);
    }
  });

  it("names each month by its own first", () => {
    const grid = buildYearGrid(2026);
    grid.forEach((m, i) => {
      expect(m.index).toBe(i);
      expect(m.first.getFullYear()).toBe(2026);
      expect(m.first.getMonth()).toBe(i);
      expect(m.first.getDate()).toBe(1);
    });
  });

  it("holds every day of its own month, in order, and nothing else", () => {
    for (const m of buildYearGrid(2026)) {
      const days = real(m.weeks);
      expect(days.every((d) => d.getMonth() === m.index)).toBe(true);
      expect(days.map((d) => d.getDate())).toEqual(
        days.map((_, i) => i + 1),
      );
    }
  });

  it("omits adjacent-month days rather than dimming them", () => {
    // January 2026 starts on a Thursday: with a Monday-first week that is three
    // leading pads, and they are pads — not 29/30/31 December
    const jan = buildYearGrid(2026, 1)[0];
    expect(jan.weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(jan.weeks[0][3]?.getDate()).toBe(1);
    // and the whole year holds exactly 365 real cells, not 12 × 42
    expect(buildYearGrid(2026).reduce((n, m) => n + real(m.weeks).length, 0))
      .toBe(365);
  });

  it("counts a leap February", () => {
    const feb = buildYearGrid(2024)[1];
    expect(real(feb.weeks)).toHaveLength(29);
    expect(buildYearGrid(2024).reduce((n, m) => n + real(m.weeks).length, 0))
      .toBe(366);
  });

  it("honours weekStartsOn", () => {
    // 1 February 2026 is a Sunday
    const sundayFirst = buildYearGrid(2026, 0)[1];
    expect(sundayFirst.weeks[0][0]?.getDate()).toBe(1);
    const mondayFirst = buildYearGrid(2026, 1)[1];
    expect(mondayFirst.weeks[0].slice(0, 6)).toEqual(new Array(6).fill(null));
    expect(mondayFirst.weeks[0][6]?.getDate()).toBe(1);
  });

  it("never returns a month whose real days spill past six rows", () => {
    // the worst case: a 31-day month starting on the last column
    for (let y = 2020; y <= 2035; y++)
      for (const m of buildYearGrid(y, 1))
        expect(real(m.weeks).length).toBe(
          new Date(y, m.index + 1, 0).getDate(),
        );
  });
});

describe("weekdayColumns", () => {
  it("is seven consecutive days starting on weekStartsOn", () => {
    for (const start of [0, 1, 6]) {
      const cols = weekdayColumns(start);
      expect(cols).toHaveLength(7);
      expect(cols[0].getDay()).toBe(start);
      cols.forEach((d, i) => expect(d.getDay()).toBe((start + i) % 7));
    }
  });
});

/* ── bucketing ─────────────────────────────────────────────────────── */

describe("densityBucket", () => {
  it("is 0 for an empty, negative or NaN day", () => {
    expect(densityBucket(0)).toBe(0);
    expect(densityBucket(-30)).toBe(0);
    expect(densityBucket(Number.NaN)).toBe(0);
  });

  it("steps on quarters of a nominal day", () => {
    expect(densityBucket(1)).toBe(1);
    expect(densityBucket(FULL_DAY_MINUTES * 0.24)).toBe(1);
    expect(densityBucket(FULL_DAY_MINUTES * 0.25)).toBe(2);
    expect(densityBucket(FULL_DAY_MINUTES * 0.49)).toBe(2);
    expect(densityBucket(FULL_DAY_MINUTES * 0.5)).toBe(3);
    expect(densityBucket(FULL_DAY_MINUTES - 1)).toBe(3);
    expect(densityBucket(FULL_DAY_MINUTES)).toBe(4);
  });

  it("saturates rather than overflowing the ramp", () => {
    expect(densityBucket(FULL_DAY_MINUTES * 10)).toBe(4);
    expect(DENSITY_MIX).toHaveLength(5);
  });

  it("takes a caller's own idea of a full day", () => {
    expect(densityBucket(60, 240)).toBe(2);
    expect(densityBucket(60, 60)).toBe(4);
    // a nonsensical reference falls back rather than dividing by zero
    expect(densityBucket(FULL_DAY_MINUTES, 0)).toBe(4);
  });
});

describe("densityFill", () => {
  it("paints nothing for an empty day", () => {
    expect(densityFill(0)).toBe("transparent");
  });

  it("mixes a theme token, never a literal colour", () => {
    for (const b of [1, 2, 3, 4] as const) {
      const css = densityFill(b);
      expect(css).toContain("var(--foreground)");
      expect(css).toContain("in oklab");
      expect(css).not.toMatch(/#[0-9a-f]{3,8}|rgb|hsl/i);
    }
  });

  it("is monotonic — a busier day is never a paler one", () => {
    const mix = ([1, 2, 3, 4] as const).map(
      (b) => Number(/ (\d+)%/.exec(densityFill(b))![1]),
    );
    expect(mix).toEqual([...mix].sort((a, b) => a - b));
    expect(new Set(mix).size).toBe(mix.length);
  });
});

/* ── counting the store ────────────────────────────────────────────── */

const YEAR = {
  start: at(2026, 0, 1),
  end: at(2027, 0, 1),
  expand: false as const,
};

describe("densityByDay", () => {
  it("counts a plain event on its own day", () => {
    const d = densityByDay(
      [timed("a", inst(2026, 2, 4, 9), inst(2026, 2, 4, 10))],
      YEAR,
    );
    const load = loadOn(d, at(2026, 2, 4));
    expect(load).toEqual({ count: 1, minutes: 60, bucket: 1 });
    // every other day is empty, and an absent day allocates nothing
    expect(loadOn(d, at(2026, 2, 5))).toEqual({
      count: 0,
      minutes: 0,
      bucket: 0,
    });
    expect(d.size).toBe(1);
  });

  it("accumulates several events on one day", () => {
    const d = densityByDay(
      [
        timed("a", inst(2026, 2, 4, 9), inst(2026, 2, 4, 11)),
        timed("b", inst(2026, 2, 4, 13), inst(2026, 2, 4, 15)),
      ],
      YEAR,
    );
    expect(loadOn(d, at(2026, 2, 4))).toEqual({
      count: 2,
      minutes: 240,
      bucket: 3,
    });
  });

  it("splits a cross-midnight event across both days", () => {
    const d = densityByDay(
      [timed("a", inst(2026, 2, 4, 22), inst(2026, 2, 5, 2))],
      YEAR,
    );
    expect(loadOn(d, at(2026, 2, 4)).minutes).toBe(120);
    expect(loadOn(d, at(2026, 2, 5)).minutes).toBe(120);
    expect(loadOn(d, at(2026, 2, 4)).count).toBe(1);
    expect(loadOn(d, at(2026, 2, 5)).count).toBe(1);
  });

  it("does not touch a day an event merely ends at midnight of", () => {
    const d = densityByDay(
      [timed("a", inst(2026, 2, 4, 22), inst(2026, 2, 5, 0))],
      YEAR,
    );
    expect(loadOn(d, at(2026, 2, 4)).minutes).toBe(120);
    expect(loadOn(d, at(2026, 2, 5))).toEqual(
      { count: 0, minutes: 0, bucket: 0 },
    );
  });

  it("books a whole nominal day per day of an all-day span", () => {
    // exclusive end: 4th–6th inclusive
    const d = densityByDay([allDay("a", "2026-03-04", "2026-03-07")], YEAR);
    for (const day of [4, 5, 6])
      expect(loadOn(d, at(2026, 2, day))).toEqual({
        count: 1,
        minutes: FULL_DAY_MINUTES,
        bucket: 4,
      });
    expect(loadOn(d, at(2026, 2, 7)).count).toBe(0);
  });

  it("treats a backwards or zero-length all-day span as its own day", () => {
    const d = densityByDay([allDay("a", "2026-03-04", "2026-03-04")], YEAR);
    expect(loadOn(d, at(2026, 2, 4)).count).toBe(1);
    expect(d.size).toBe(1);
  });

  it("counts a free event without booking any minutes, and floors the bucket", () => {
    const d = densityByDay(
      [timed("a", inst(2026, 2, 4, 9), inst(2026, 2, 4, 17), { busy: false })],
      YEAR,
    );
    // the two channels must agree: something is there, so it is not blank
    expect(loadOn(d, at(2026, 2, 4))).toEqual({
      count: 1,
      minutes: 0,
      bucket: 1,
    });
  });

  it("drops days outside the window, including a span that runs past it", () => {
    const d = densityByDay(
      [
        timed("before", inst(2025, 11, 31, 9), inst(2025, 11, 31, 10)),
        timed("after", inst(2027, 0, 1, 9), inst(2027, 0, 1, 10)),
        // starts in the old year, runs into the new one
        timed("straddle", inst(2025, 11, 31, 22), inst(2026, 0, 1, 3)),
      ],
      YEAR,
    );
    expect(d.size).toBe(1);
    expect(loadOn(d, at(2026, 0, 1)).minutes).toBe(180);
  });

  it("ignores unparseable instants rather than throwing", () => {
    const d = densityByDay(
      [timed("bad", "not-a-date", "also-not"), timed("ok", inst(2026, 5, 1, 9), inst(2026, 5, 1, 10))],
      YEAR,
    );
    expect(d.size).toBe(1);
    expect(loadOn(d, at(2026, 5, 1)).count).toBe(1);
  });

  it("returns nothing for an empty or inverted window", () => {
    const e = [timed("a", inst(2026, 2, 4, 9), inst(2026, 2, 4, 10))];
    expect(densityByDay(e, { ...YEAR, end: YEAR.start }).size).toBe(0);
    expect(
      densityByDay(e, { start: at(2027, 0, 1), end: at(2026, 0, 1), expand: false })
        .size,
    ).toBe(0);
  });

  it("counts every occurrence of a rule through the expansion seam", () => {
    const master = timed("standup", inst(2026, 0, 5, 9), inst(2026, 0, 5, 9, 30), {
      rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4",
    });
    const d = densityByDay([master], { start: at(2026, 0, 1), end: at(2027, 0, 1) });
    for (const day of [5, 12, 19, 26])
      expect(loadOn(d, at(2026, 0, day)).count).toBe(1);
    expect(d.size).toBe(4);
  });

  it("places a master exactly once when expansion is switched off", () => {
    const master = timed("standup", inst(2026, 0, 5, 9), inst(2026, 0, 5, 9, 30), {
      rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4",
    });
    expect(densityByDay([master], YEAR).size).toBe(1);
  });

  it("scales its buckets to a caller's full day", () => {
    const e = [timed("a", inst(2026, 2, 4, 9), inst(2026, 2, 4, 11))];
    expect(loadOn(densityByDay(e, YEAR), at(2026, 2, 4)).bucket).toBe(2);
    expect(
      loadOn(densityByDay(e, { ...YEAR, fullDayMinutes: 120 }), at(2026, 2, 4))
        .bucket,
    ).toBe(4);
  });
});

describe("describeLoad", () => {
  it("says the count, singular and plural", () => {
    expect(describeLoad({ count: 0, minutes: 0, bucket: 0 })).toBe("no events");
    expect(describeLoad({ count: 1, minutes: 60, bucket: 1 })).toBe("1 event");
    expect(describeLoad({ count: 4, minutes: 60, bucket: 1 })).toBe("4 events");
  });
});

/* ── the view descriptor + navigation ──────────────────────────────── */

describe("resolveView('year')", () => {
  it("is 1 January to 31 December, consecutive", () => {
    const v = resolveView("year", 1, at(2026, 6, 15));
    expect(v.kind).toBe("year");
    expect(v.dayCount).toBe(365);
    expect(v.days).toHaveLength(365);
    expect(v.year?.getFullYear()).toBe(2026);
    expect(v.year?.getMonth()).toBe(0);
    expect(v.days[0].getTime()).toBe(at(2026, 0, 1).getTime());
    expect(v.days[364].getTime()).toBe(at(2026, 11, 31).getTime());
    for (let i = 1; i < v.days.length; i++)
      expect(v.days[i].getTime()).toBeGreaterThan(v.days[i - 1].getTime());
  });

  it("counts a leap year", () => {
    expect(resolveView("year", 1, at(2024, 6, 15)).dayCount).toBe(366);
  });

  it("names every column, one Intl call per weekday", () => {
    const v = resolveView("year", 1, at(2026, 6, 15));
    expect(v.namesShort).toHaveLength(365);
    expect(v.namesLong).toHaveLength(365);
    // 1 January 2026 is a Thursday
    expect(v.namesLong[0]).toBe("Thursday");
    expect(v.namesLong[7]).toBe("Thursday");
    expect(v.namesShort[0]).toBe("Thu");
    // the memo must not leak between weekdays
    expect(new Set(v.namesLong).size).toBe(7);
  });

  it("still names the other views the way it always did", () => {
    const week = resolveView("week", 1, at(2026, 1, 11));
    expect(week.namesShort).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(week.namesLong[0]).toBe("Monday");
    expect(resolveView("month", 1, at(2026, 1, 11)).namesShort).toHaveLength(42);
  });
});

describe("year navigation", () => {
  it("steps a whole year, normalised to 1 January", () => {
    const back = stepAnchor("year", at(2026, 6, 15), -1);
    expect([back.getFullYear(), back.getMonth(), back.getDate()]).toEqual([
      2025, 0, 1,
    ]);
    const fwd = stepAnchor("year", at(2026, 1, 29), 1);
    expect([fwd.getFullYear(), fwd.getMonth(), fwd.getDate()]).toEqual([
      2027, 0, 1,
    ]);
  });

  it("cannot drift: stepping there and back is the identity", () => {
    let d = at(2024, 1, 29);
    for (let i = 0; i < 5; i++) d = stepAnchor("year", d, 1);
    for (let i = 0; i < 5; i++) d = stepAnchor("year", d, -1);
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2024, 0, 1]);
  });

  it("goes to today as 1 January of this year", () => {
    const t = todayAnchor("year", at(2026, 6, 15));
    expect([t.getFullYear(), t.getMonth(), t.getDate()]).toEqual([2026, 0, 1]);
  });

  it("titles itself with the year alone", () => {
    const v = resolveView("year", 1, at(2026, 6, 15));
    expect(formatViewTitle(v)).toBe("2026");
  });
});

describe("isoWeek", () => {
  it("numbers an ordinary week", () => {
    expect(isoWeek(at(2026, 7, 7))).toBe(32);
    expect(isoWeek(at(2026, 7, 3))).toBe(32); // Monday of the same week
    expect(isoWeek(at(2026, 7, 9))).toBe(32); // Sunday of the same week
    expect(isoWeek(at(2026, 7, 10))).toBe(33);
  });

  it("puts 1 January in the previous year's last week when it belongs there", () => {
    // 1 January 2027 is a Friday — ISO week 53 of 2026
    expect(isoWeek(at(2027, 0, 1))).toBe(53);
    expect(isoWeekYear(at(2027, 0, 1))).toBe(2026);
  });

  it("puts late December in the next year's week 1 when it belongs there", () => {
    // 31 December 2019 is a Tuesday — ISO week 1 of 2020
    expect(isoWeek(at(2019, 11, 31))).toBe(1);
    expect(isoWeekYear(at(2019, 11, 31))).toBe(2020);
  });

  it("starts a year on week 1 when 1 January is Monday-to-Thursday", () => {
    expect(isoWeek(at(2026, 0, 1))).toBe(1); // Thursday
    expect(isoWeekYear(at(2026, 0, 1))).toBe(2026);
  });

  it("is independent of weekStartsOn — an ISO week always starts Monday", () => {
    // Sunday 9 August 2026 is the END of week 32, not the start of 33
    expect(isoWeek(at(2026, 7, 9))).toBe(32);
  });

  it("never leaves 1–53", () => {
    for (let y = 1990; y <= 2040; y++)
      for (let m = 0; m < 12; m++)
        for (const d of [1, 15, 28]) {
          const w = isoWeek(at(y, m, d));
          expect(w).toBeGreaterThanOrEqual(1);
          expect(w).toBeLessThanOrEqual(53);
        }
  });
});
