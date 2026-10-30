import { describe, expect, it } from "vitest";
import { addDays } from "./instant";
import {
  formatViewTitle,
  rangeOfView,
  stepAnchor,
  stepLabel,
  todayAnchor,
} from "./navigation";
import {
  AGENDA_DAYS,
  isTimeGridView,
  MONTH_DAYS,
  resolveView,
  viewKind,
} from "./calendar-types";

const localDate = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;

describe("unaligned time-grid ranges", () => {
  it.each(["week", "workweek"] as const)("starts %s on the anchor only when unaligned", (view) => {
    const anchor = localDate(2026, 10, 22);
    expect(iso(resolveView(view, 1, anchor).days[0])).toBe("2026-10-19");
    expect(iso(resolveView(view, 1, anchor, { unaligned: true }).days[0])).toBe("2026-10-22");
  });

  it("resolves adjacent ranges from an unaligned first day", () => {
    const current = resolveView("week", 1, localDate(2026, 10, 22), { unaligned: true });
    for (const offset of [-1, 1]) {
      const start = addDays(current.days[0], offset * current.dayCount);
      expect(iso(resolveView("week", 1, start, { unaligned: true }).days[0])).toBe(iso(start));
    }
  });
});

describe("stepAnchor", () => {
  it("steps a day view by a day", () => {
    const d = localDate(2026, 2, 11);
    expect(iso(stepAnchor("day", d, 1))).toBe("2026-02-12");
    expect(iso(stepAnchor("day", d, -1))).toBe("2026-02-10");
  });

  it("steps a week view by seven days", () => {
    const d = localDate(2026, 2, 11);
    expect(iso(stepAnchor("week", d, 1))).toBe("2026-02-18");
    expect(iso(stepAnchor("week", d, -1))).toBe("2026-02-04");
  });

  it("workweek pages by a calendar week without showing weekends", () => {
    const monday = localDate(2026, 2, 9);
    const next = stepAnchor("workweek", monday, 1);
    expect(resolveView("workweek", 0, next).days.map(iso)).toEqual([
      "2026-02-16",
      "2026-02-17",
      "2026-02-18",
      "2026-02-19",
      "2026-02-20",
    ]);
    expect(stepLabel("workweek", 1)).toBe("Next workweek");
  });

  it("steps an n-day view by its own width, so pages tile", () => {
    const d = localDate(2026, 2, 11);
    expect(iso(stepAnchor(3, d, 1))).toBe("2026-02-14");
    expect(iso(stepAnchor(9, d, 1))).toBe("2026-02-20");
    expect(iso(stepAnchor(3, d, -1))).toBe("2026-02-08");
  });

  it("steps an agenda by a whole page", () => {
    const d = localDate(2026, 2, 11);
    const next = stepAnchor("agenda", d, 1);
    expect(Math.round((next.getTime() - d.getTime()) / 86_400_000)).toBe(
      AGENDA_DAYS,
    );
  });

  it("steps a month by a calendar month, normalised to the 1st", () => {
    // The whole point: from Jan 31, "+1 month" must be February, not March 3.
    expect(iso(stepAnchor("month", localDate(2026, 1, 31), 1))).toBe(
      "2026-02-01",
    );
    expect(iso(stepAnchor("month", localDate(2026, 3, 31), -1))).toBe(
      "2026-02-01",
    );
  });

  it("rolls the year in both directions", () => {
    expect(iso(stepAnchor("month", localDate(2026, 1, 1), -1))).toBe(
      "2025-12-01",
    );
    expect(iso(stepAnchor("month", localDate(2026, 12, 1), 1))).toBe(
      "2027-01-01",
    );
    expect(iso(stepAnchor("day", localDate(2025, 12, 31), 1))).toBe(
      "2026-01-01",
    );
  });

  it("twelve month steps come back to the same month a year on", () => {
    let d = localDate(2026, 1, 1);
    for (let i = 0; i < 12; i++) d = stepAnchor("month", d, 1);
    expect(iso(d)).toBe("2027-01-01");
  });

  it("a step and its inverse round-trip for every fixed-width view", () => {
    for (const view of ["day", "week", "agenda", 2, 5, 9] as const) {
      const d = localDate(2026, 2, 11);
      expect(iso(stepAnchor(view, stepAnchor(view, d, 1), -1))).toBe(
        "2026-02-11",
      );
    }
  });

  it("never mutates the date it was given", () => {
    const d = localDate(2026, 2, 11);
    stepAnchor("month", d, 1);
    stepAnchor("week", d, -1);
    expect(iso(d)).toBe("2026-02-11");
  });

  it("normalises the time of day away", () => {
    const noon = new Date(2026, 1, 11, 13, 45, 30, 500);
    const out = stepAnchor("day", noon, 1);
    expect([out.getHours(), out.getMinutes(), out.getSeconds()]).toEqual([
      0, 0, 0,
    ]);
  });
});

describe("todayAnchor", () => {
  it("is local midnight today for a time-grid view", () => {
    const now = new Date(2026, 1, 11, 9, 30);
    expect(iso(todayAnchor("week", now))).toBe("2026-02-11");
    expect(todayAnchor("week", now).getHours()).toBe(0);
  });

  it("is the 1st for a month view — 'today' there means 'this month'", () => {
    expect(iso(todayAnchor("month", new Date(2026, 1, 11)))).toBe("2026-02-01");
  });
});

describe("rangeOfView", () => {
  it("ends at midnight AFTER the last visible day", () => {
    const v = resolveView("week", 1, localDate(2026, 2, 11));
    const { start, end } = rangeOfView(v);
    expect(iso(start)).toBe("2026-02-09");
    expect(iso(end)).toBe("2026-02-16"); // exclusive: the Monday after
  });

  it("covers a single day as a 24h half-open range", () => {
    const { start, end } = rangeOfView(resolveView("day", 1, localDate(2026, 2, 11)));
    expect(iso(start)).toBe("2026-02-11");
    expect(iso(end)).toBe("2026-02-12");
  });

  it("covers a month grid's leading and trailing days", () => {
    const v = resolveView("month", 1, localDate(2026, 2, 11));
    const { start, end } = rangeOfView(v);
    // February 2026 starts on a Sunday, so a Monday-start grid opens on Jan 26
    expect(iso(start)).toBe("2026-01-26");
    expect(iso(v.days[41])).toBe("2026-03-08");
    expect(iso(end)).toBe("2026-03-09");
  });

  it("survives an empty descriptor", () => {
    const { start, end } = rangeOfView({ days: [] });
    expect(start.getTime()).toBe(end.getTime());
  });
});

describe("formatViewTitle", () => {
  const title = (v: Parameters<typeof formatViewTitle>[0]) =>
    formatViewTitle(v, "en-US");

  it("names the month for a month view, not the grid's first day", () => {
    // the grid opens in January; the title must still say February
    const v = resolveView("month", 1, localDate(2026, 2, 11));
    expect(iso(v.days[0])).toBe("2026-01-26");
    expect(title(v)).toBe("February 2026");
  });

  it("names a single day in full", () => {
    expect(title(resolveView("day", 1, localDate(2026, 2, 11)))).toBe(
      "Wednesday, February 11, 2026",
    );
  });

  it("collapses a range inside one month", () => {
    expect(title(resolveView("week", 1, localDate(2026, 2, 11)))).toBe(
      "February 2026",
    );
  });

  it("shows both months when a range spans two", () => {
    // Mon 23 Feb 2026 + 9 days runs into March
    expect(title(resolveView(9, 1, localDate(2026, 2, 23)))).toBe(
      "Feb – Mar 2026",
    );
  });

  it("shows both years when a range spans two", () => {
    expect(title(resolveView(4, 1, localDate(2025, 12, 30)))).toBe(
      "Dec 2025 – Jan 2026",
    );
  });

  it("is empty for an empty descriptor", () => {
    expect(title({ kind: "week", days: [] })).toBe("");
  });
});

describe("stepLabel", () => {
  it("names the unit, because the unit is the whole question", () => {
    expect(stepLabel("week", -1)).toBe("Previous week");
    expect(stepLabel("week", 1)).toBe("Next week");
    expect(stepLabel("month", 1)).toBe("Next month");
    expect(stepLabel("day", -1)).toBe("Previous day");
  });

  it("spells out how many days an n-day or agenda step covers", () => {
    expect(stepLabel(3, 1)).toBe("Next 3 days");
    expect(stepLabel(9, -1)).toBe("Previous 9 days");
    expect(stepLabel("agenda", 1)).toBe(`Next ${AGENDA_DAYS} days`);
  });
});

describe("viewKind / isTimeGridView", () => {
  it("classifies every view", () => {
    expect(viewKind("day")).toBe("day");
    expect(viewKind("week")).toBe("week");
    expect(viewKind("month")).toBe("month");
    expect(viewKind("agenda")).toBe("agenda");
    expect(viewKind(3)).toBe("days");
    expect(viewKind(9)).toBe("days");
  });

  it("only day / n-day / week draw the hour grid", () => {
    expect(isTimeGridView("day")).toBe(true);
    expect(isTimeGridView("week")).toBe(true);
    expect(isTimeGridView(9)).toBe(true);
    expect(isTimeGridView("days")).toBe(true);
    expect(isTimeGridView("month")).toBe(false);
    expect(isTimeGridView("agenda")).toBe(false);
  });
});

describe("resolveView — month & agenda", () => {
  it("month is 42 week-aligned columns around the month it names", () => {
    const v = resolveView("month", 1, localDate(2026, 2, 11));
    expect(v.kind).toBe("month");
    expect(v.dayCount).toBe(MONTH_DAYS);
    expect(v.days).toHaveLength(MONTH_DAYS);
    expect(iso(v.month!)).toBe("2026-02-01");
    // Monday-start: Feb 1 2026 is a Sunday, so the grid opens on Jan 26
    expect(v.days[0].getDay()).toBe(1);
    expect(iso(v.days[0])).toBe("2026-01-26");
  });

  it("month honours weekStartsOn", () => {
    const v = resolveView("month", 0, localDate(2026, 2, 11));
    expect(v.days[0].getDay()).toBe(0);
    expect(iso(v.days[0])).toBe("2026-02-01");
  });

  it("month always covers its whole month", () => {
    for (const [y, m] of [
      [2026, 2],
      [2026, 3],
      [2028, 2], // leap
      [2026, 8],
      [2025, 12],
    ] as const) {
      for (const startsOn of [0, 1, 6]) {
        const v = resolveView("month", startsOn, localDate(y, m, 15));
        const first = localDate(y, m, 1);
        const last = new Date(y, m, 0); // day 0 of next month = last of this
        expect(v.days.some((d) => iso(d) === iso(first))).toBe(true);
        expect(v.days.some((d) => iso(d) === iso(last))).toBe(true);
      }
    }
  });

  it("month columns are still consecutive days", () => {
    const v = resolveView("month", 1, localDate(2026, 3, 15));
    v.days.forEach((d, i) => {
      if (i === 0) return;
      const prev = v.days[i - 1];
      expect(Math.round((d.getTime() - prev.getTime()) / 3_600_000)).toBeCloseTo(
        24,
        -1,
      );
    });
  });

  it("agenda is a rolling page starting at the anchor", () => {
    const v = resolveView("agenda", 1, localDate(2026, 2, 11));
    expect(v.kind).toBe("agenda");
    expect(v.dayCount).toBe(AGENDA_DAYS);
    expect(iso(v.days[0])).toBe("2026-02-11");
    expect(v.month).toBeUndefined();
  });

  it("carries kind on every view", () => {
    expect(resolveView("week", 1, localDate(2026, 2, 11)).kind).toBe("week");
    expect(resolveView(4, 1, localDate(2026, 2, 11)).kind).toBe("days");
  });
});

describe("timeline navigation", () => {
  it("steps a timeline by one day", () => {
    const from = new Date(2026, 8, 1);
    expect(stepAnchor("timeline", from, 1).getDate()).toBe(2);
    expect(stepAnchor("timeline", from, -1).getDate()).toBe(31);
  });

  it("names the step", () => {
    expect(stepLabel("timeline", 1)).toBe("Next timeline");
  });

  it("resolves without crashing — regression guard for the RangeError a timeline view used to throw on mount", () => {
    // `resolveView`'s n-day fallback branch used to run `Math.round("timeline" as number)`,
    // producing NaN and then `Array.from({ length: NaN }, ...)`, which throws.
    const v = resolveView("timeline", 1, localDate(2026, 8, 1));
    expect(v.kind).toBe("timeline");
    expect(v.dayCount).toBeGreaterThan(0);
    expect(Array.isArray(v.days)).toBe(true);
  });
});
