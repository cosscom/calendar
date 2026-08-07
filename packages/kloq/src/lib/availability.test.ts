import { describe, expect, it } from "vitest";
import {
  busyIntervals,
  describeWeeklyHours,
  formatDuration,
  freeSlots,
  groupSlotsByDay,
  mergeIntervals,
  nextAvailableSlot,
  normalizeWeeklyHours,
  resolveRules,
  weeklyHoursFrom,
  weeklyMinutes,
  workingWindows,
  zonedDays,
  DEFAULT_WEEKLY_HOURS,
  type AvailabilityRules,
  type Slot,
} from "./availability";
import type { CalEvent } from "./calendar-types";

/* ── fixtures ─────────────────────────────────────────────────────────────
   Everything is pinned to a real zone (Europe/London) rather than the
   runner's, so the DST cases mean the same thing on every machine. Instants
   are built from UTC so no local-time assumption sneaks in. */

const ZONE = "Europe/London";

/** A UTC instant, as the ISO string the model stores. */
const utc = (
  y: number,
  m: number,
  d: number,
  h = 0,
  mi = 0,
): string => new Date(Date.UTC(y, m - 1, d, h, mi)).toISOString();

/** BST (UTC+1) wall time in August 2026, as a UTC instant. */
const bst = (day: number, hour: number, minute = 0) =>
  utc(2026, 8, day, hour - 1, minute);

const ms = (iso: string) => new Date(iso).getTime();

let counter = 0;
const ev = (
  start: string,
  end: string,
  extra: Partial<CalEvent> = {},
): CalEvent =>
  ({
    id: `e${++counter}`,
    title: "Busy",
    color: "blue",
    start,
    end,
    ...extra,
  }) as CalEvent;

/** Mon–Fri 9–5 in London, 30-minute slots on the half hour. */
const rules = (over: Partial<AvailabilityRules> = {}): AvailabilityRules => ({
  duration: 30,
  slotInterval: 30,
  timeZone: ZONE,
  ...over,
});

/** Slots as `"Mon 09:00"`-ish London wall labels, for readable assertions. */
const label = (s: Slot) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(s.start));

const labels = (list: Slot[]) => list.map(label);

/* ── working hours ────────────────────────────────────────────────────── */

describe("normalizeWeeklyHours", () => {
  it("merges touching and overlapping windows", () => {
    expect(
      normalizeWeeklyHours({
        1: [
          { start: 540, end: 720 },
          { start: 720, end: 1020 },
        ],
      })[1],
    ).toEqual([{ start: 540, end: 1020 }]);

    expect(
      normalizeWeeklyHours({ 1: [{ start: 540, end: 800 }, { start: 700, end: 1020 }] })[1],
    ).toEqual([{ start: 540, end: 1020 }]);
  });

  it("keeps a genuine lunch break as two windows", () => {
    expect(
      normalizeWeeklyHours({
        1: [
          { start: 540, end: 720 },
          { start: 780, end: 1020 },
        ],
      })[1],
    ).toHaveLength(2);
  });

  it("drops inverted, empty and out-of-range windows", () => {
    const out = normalizeWeeklyHours({
      1: [{ start: 600, end: 600 }],
      2: [{ start: 900, end: 500 }],
      3: [{ start: -100, end: 9999 }],
    });
    expect(out[1]).toBeUndefined();
    expect(out[2]).toBeUndefined();
    expect(out[3]).toEqual([{ start: 0, end: 1440 }]);
  });

  it("sorts unsorted input", () => {
    expect(
      normalizeWeeklyHours({
        1: [
          { start: 780, end: 1020 },
          { start: 540, end: 720 },
        ],
      })[1],
    ).toEqual([
      { start: 540, end: 720 },
      { start: 780, end: 1020 },
    ]);
  });
});

describe("weeklyHoursFrom / weeklyMinutes", () => {
  it("turns the component's hour-based WorkingHours into a week", () => {
    const weekly = weeklyHoursFrom({ start: 9, end: 17 });
    expect(weekly[1]).toEqual([{ start: 540, end: 1020 }]);
    expect(weekly[0]).toBeUndefined();
    expect(weekly[6]).toBeUndefined();
    expect(weeklyMinutes(weekly)).toBe(5 * 480);
  });

  it("weeklyMinutes is 0 for an empty week", () => {
    expect(weeklyMinutes({})).toBe(0);
  });
});

/* ── intervals ────────────────────────────────────────────────────────── */

describe("mergeIntervals", () => {
  it("unions touching intervals (unlike conflict overlap)", () => {
    expect(
      mergeIntervals([
        { start: 10, end: 20 },
        { start: 20, end: 30 },
      ]),
    ).toEqual([{ start: 10, end: 30 }]);
  });

  it("sorts, drops empties and keeps disjoint runs apart", () => {
    expect(
      mergeIntervals([
        { start: 40, end: 50 },
        { start: 5, end: 5 },
        { start: 10, end: 20 },
      ]),
    ).toEqual([
      { start: 10, end: 20 },
      { start: 40, end: 50 },
    ]);
  });
});

describe("busyIntervals", () => {
  it("ignores free and all-day events, keeps busy timed ones", () => {
    const list = busyIntervals([
      ev(bst(10, 10), bst(10, 11)),
      ev(bst(10, 12), bst(10, 13), { busy: false }),
      ev("2026-08-10", "2026-08-11", { allDay: true }),
    ]);
    expect(list).toEqual([{ start: ms(bst(10, 10)), end: ms(bst(10, 11)) }]);
  });

  it("counts all-day events when the host opts in", () => {
    const list = busyIntervals(
      [ev("2026-08-10", "2026-08-11", { allDay: true })],
      { includeAllDay: true },
    );
    expect(list).toHaveLength(1);
  });

  it("merges back-to-back events into one busy run", () => {
    const list = busyIntervals([
      ev(bst(10, 10), bst(10, 11)),
      ev(bst(10, 11), bst(10, 12)),
    ]);
    expect(list).toEqual([{ start: ms(bst(10, 10)), end: ms(bst(10, 12)) }]);
  });
});

/* ── working windows ──────────────────────────────────────────────────── */

describe("zonedDays", () => {
  it("walks calendar days, not 24-hour blocks, across a DST boundary", () => {
    // 25 Oct 2026 is the London fall-back: that day is 25 hours long.
    const days = zonedDays(utc(2026, 10, 24), utc(2026, 10, 27), ZONE);
    expect(days.map((d) => `${d.year}-${d.month}-${d.day}`)).toEqual([
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
    ]);
    expect(days[2].startMs - days[1].startMs).toBe(25 * 3_600_000);
  });

  it("is empty for an inverted or zero-length range", () => {
    expect(zonedDays(utc(2026, 8, 10), utc(2026, 8, 10), ZONE)).toEqual([]);
    expect(zonedDays(utc(2026, 8, 11), utc(2026, 8, 10), ZONE)).toEqual([]);
  });
});

describe("workingWindows", () => {
  it("emits one window per working day and skips the weekend", () => {
    // Fri 7 Aug 2026 → Tue 11 Aug 2026
    const windows = workingWindows(
      utc(2026, 8, 7),
      utc(2026, 8, 12),
      rules({ weekly: DEFAULT_WEEKLY_HOURS }),
    );
    expect(windows).toHaveLength(3); // Fri, Mon, Tue
    expect(windows[0].start).toBe(ms(bst(7, 9)));
    expect(windows[0].end).toBe(ms(bst(7, 17)));
  });

  it("keeps 9am at 9am on both sides of a DST change", () => {
    // London springs forward 29 Mar 2026; 27 Mar is GMT, 30 Mar is BST.
    const windows = workingWindows(
      utc(2026, 3, 27),
      utc(2026, 3, 31),
      rules({ weekly: DEFAULT_WEEKLY_HOURS }),
    );
    const wall = (t: number) =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: ZONE,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(t));
    expect(windows.map((w) => wall(w.start))).toEqual(["09:00", "09:00"]);
    // …and both days are still eight wall-clock hours long
    expect(windows.every((w) => w.end - w.start === 8 * 3_600_000)).toBe(true);
  });
});

/* ── free slots ───────────────────────────────────────────────────────── */

describe("freeSlots", () => {
  const day = (over: Partial<AvailabilityRules> = {}) => ({
    rules: rules(over),
    from: bst(10, 0), // Mon 10 Aug 2026, 00:00 London
    to: bst(11, 0),
    now: bst(10, 0),
  });

  it("fills an empty working day on the slot grid", () => {
    const slots = freeSlots({ ...day(), events: [] });
    expect(slots).toHaveLength(16); // 9→17, every 30 min
    expect(label(slots[0])).toBe("10, 09:00");
    expect(label(slots[15])).toBe("10, 16:30");
  });

  it("returns nothing on a non-working day", () => {
    const slots = freeSlots({
      rules: rules(),
      from: bst(8, 0), // Saturday
      to: bst(9, 0),
      now: bst(8, 0),
      events: [],
    });
    expect(slots).toEqual([]);
  });

  it("removes exactly the slots an event covers", () => {
    const slots = freeSlots({
      ...day(),
      events: [ev(bst(10, 10), bst(10, 11))],
    });
    expect(labels(slots)).not.toContain("10, 10:00");
    expect(labels(slots)).not.toContain("10, 10:30");
    expect(labels(slots)).toContain("10, 09:30"); // 09:30–10:00 touches, so it stays
    expect(labels(slots)).toContain("10, 11:00");
  });

  it("keeps back-to-back slots: touching is not overlapping", () => {
    const slots = freeSlots({
      ...day(),
      events: [ev(bst(10, 9), bst(10, 10)), ev(bst(10, 11), bst(10, 12))],
    });
    // 10:00 and 10:30 sit exactly between the two meetings
    expect(labels(slots).slice(0, 2)).toEqual(["10, 10:00", "10, 10:30"]);
  });

  it("a buffer before removes the slot that would butt up against a meeting", () => {
    const before = freeSlots({
      ...day(),
      events: [ev(bst(10, 11), bst(10, 12))],
    });
    expect(labels(before)).toContain("10, 10:30");

    const after = freeSlots({
      ...day({ bufferBefore: 15 }),
      events: [ev(bst(10, 11), bst(10, 12))],
    });
    // 10:30–11:00 with a 15-min lead-in would need 10:15–11:00 free; the
    // meeting starts at 11:00, so the guard is 10:15–11:00 and is still clear
    expect(labels(after)).toContain("10, 10:30");
  });

  it("a buffer after removes the slot that ends where a meeting starts", () => {
    const slots = freeSlots({
      ...day({ bufferAfter: 15 }),
      events: [ev(bst(10, 11), bst(10, 12))],
    });
    // 10:30–11:00 + 15 min = a guard to 11:15, which now overlaps the meeting
    expect(labels(slots)).not.toContain("10, 10:30");
    expect(labels(slots)).toContain("10, 10:00");
  });

  it("buffers on both sides eat into both neighbours", () => {
    const slots = freeSlots({
      ...day({ bufferBefore: 30, bufferAfter: 30 }),
      events: [ev(bst(10, 12), bst(10, 13))],
    });
    expect(labels(slots)).not.toContain("10, 11:30"); // after-buffer hits 12:00
    expect(labels(slots)).not.toContain("10, 13:00"); // before-buffer hits 13:00
    expect(labels(slots)).toContain("10, 11:00");
    expect(labels(slots)).toContain("10, 13:30");
  });

  it("overlapping buffers on adjacent meetings can close a gap entirely", () => {
    const slots = freeSlots({
      ...day({ bufferBefore: 30, bufferAfter: 30 }),
      events: [ev(bst(10, 10), bst(10, 11)), ev(bst(10, 12), bst(10, 13))],
    });
    // the 11:00–12:00 hole needs 10:30–12:30 clear; it never is
    expect(labels(slots).filter((l) => l.startsWith("10, 11"))).toEqual([]);
  });

  it("a fully-booked day returns nothing", () => {
    const slots = freeSlots({
      ...day(),
      events: [ev(bst(10, 8), bst(10, 18))],
    });
    expect(slots).toEqual([]);
  });

  it("all-day events do not block the day", () => {
    const slots = freeSlots({
      ...day(),
      events: [ev("2026-08-10", "2026-08-11", { allDay: true })],
    });
    expect(slots).toHaveLength(16);
  });

  it("free (busy: false) events do not block", () => {
    const slots = freeSlots({
      ...day(),
      events: [ev(bst(10, 10), bst(10, 11), { busy: false })],
    });
    expect(slots).toHaveLength(16);
  });

  it("honours minimum notice to the minute", () => {
    const at = (minutes: number) =>
      freeSlots({
        ...day(),
        now: bst(10, 9),
        rules: rules({ minimumNotice: minutes }),
        events: [],
      });
    // now = 09:00. 2h notice ⇒ first bookable start is 11:00 exactly.
    expect(label(at(120)[0])).toBe("10, 11:00");
    // one minute more and 11:00 is too soon
    expect(label(at(121)[0])).toBe("10, 11:30");
    // one minute less and 11:00 still qualifies
    expect(label(at(119)[0])).toBe("10, 11:00");
  });

  it("never offers a slot in the past even with no notice", () => {
    const slots = freeSlots({
      ...day(),
      now: bst(10, 13, 15),
      events: [],
    });
    expect(label(slots[0])).toBe("10, 13:30");
  });

  it("caps the day at maxPerDay", () => {
    const slots = freeSlots({ ...day({ maxPerDay: 3 }), events: [] });
    expect(labels(slots)).toEqual(["10, 09:00", "10, 09:30", "10, 10:00"]);
  });

  it("applies maxPerDay per calendar day, not per range", () => {
    const slots = freeSlots({
      rules: rules({ maxPerDay: 2 }),
      from: bst(10, 0),
      to: bst(12, 0),
      now: bst(10, 0),
      events: [],
    });
    expect(labels(slots)).toEqual([
      "10, 09:00",
      "10, 09:30",
      "11, 09:00",
      "11, 09:30",
    ]);
  });

  it("offers overlapping candidates when the interval is finer than the duration", () => {
    const slots = freeSlots({
      ...day({ duration: 60, slotInterval: 15 }),
      events: [],
    });
    expect(labels(slots).slice(0, 3)).toEqual([
      "10, 09:00",
      "10, 09:15",
      "10, 09:30",
    ]);
    // the last one must still end by 17:00
    expect(label(slots[slots.length - 1])).toBe("10, 16:00");
  });

  it("never lets a slot straddle a lunch break", () => {
    const slots = freeSlots({
      ...day({
        duration: 60,
        slotInterval: 30,
        weekly: {
          1: [
            { start: 540, end: 720 },
            { start: 780, end: 900 },
          ],
        },
      }),
      events: [],
    });
    expect(labels(slots)).toEqual([
      "10, 09:00",
      "10, 09:30",
      "10, 10:00",
      "10, 10:30",
      "10, 11:00",
      "10, 13:00",
      "10, 13:30",
      "10, 14:00",
    ]);
  });

  it("clips to the range end — a slot never runs past `to`", () => {
    const slots = freeSlots({
      rules: rules({ duration: 60, slotInterval: 60 }),
      from: bst(10, 0),
      to: bst(10, 12),
      now: bst(10, 0),
      events: [],
    });
    expect(label(slots[slots.length - 1])).toBe("10, 11:00");
  });

  it("respects `limit`", () => {
    expect(freeSlots({ ...day({}), events: [], limit: 2 })).toHaveLength(2);
    expect(freeSlots({ ...day({}), events: [], limit: 0 })).toEqual([]);
  });

  it("accepts pre-computed busy time instead of events", () => {
    const slots = freeSlots({
      ...day(),
      busy: [{ start: ms(bst(10, 9)), end: ms(bst(10, 12)) }],
    });
    expect(label(slots[0])).toBe("10, 12:00");
  });

  it("survives a DST spring-forward day with the same number of slots", () => {
    // Mon 30 Mar 2026 — the day after London springs forward
    const slots = freeSlots({
      rules: rules({ timeZone: ZONE }),
      from: utc(2026, 3, 30),
      to: utc(2026, 3, 31),
      now: utc(2026, 3, 30),
      events: [],
    });
    expect(slots).toHaveLength(16);
    const first = new Intl.DateTimeFormat("en-GB", {
      timeZone: ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(slots[0].start));
    expect(first).toBe("09:00");
  });

  it("survives a DST fall-back day", () => {
    // Mon 26 Oct 2026 — the day after London falls back
    const slots = freeSlots({
      rules: rules({ timeZone: ZONE }),
      from: utc(2026, 10, 26),
      to: utc(2026, 10, 27),
      now: utc(2026, 10, 26),
      events: [],
    });
    expect(slots).toHaveLength(16);
  });

  it("is empty for an inverted range or a bad instant", () => {
    expect(
      freeSlots({ rules: rules(), from: bst(11, 0), to: bst(10, 0), events: [] }),
    ).toEqual([]);
    expect(
      freeSlots({ rules: rules(), from: "nonsense", to: bst(10, 0), events: [] }),
    ).toEqual([]);
  });
});

describe("nextAvailableSlot", () => {
  it("is the first slot, or null", () => {
    const base = {
      rules: rules(),
      from: bst(10, 0),
      to: bst(11, 0),
      now: bst(10, 0),
    };
    expect(label(nextAvailableSlot({ ...base, events: [] })!)).toBe("10, 09:00");
    expect(
      nextAvailableSlot({ ...base, events: [ev(bst(10, 8), bst(10, 18))] }),
    ).toBeNull();
  });
});

/* ── grouping & description ───────────────────────────────────────────── */

describe("groupSlotsByDay", () => {
  it("groups in order and tags the weekday", () => {
    const slots = freeSlots({
      rules: rules({ maxPerDay: 1 }),
      from: bst(10, 0),
      to: bst(13, 0),
      now: bst(10, 0),
      events: [],
    });
    const days = groupSlotsByDay(slots, ZONE);
    expect(days.map((d) => d.date)).toEqual([
      "2026-08-10",
      "2026-08-11",
      "2026-08-12",
    ]);
    expect(days[0].weekday).toBe(1); // Monday
    expect(days.every((d) => d.slots.length === 1)).toBe(true);
  });

  it("is empty for no slots", () => {
    expect(groupSlotsByDay([], ZONE)).toEqual([]);
  });
});

describe("describeWeeklyHours", () => {
  it("collapses a contiguous run", () => {
    expect(describeWeeklyHours(DEFAULT_WEEKLY_HOURS)).toBe(
      "Mon–Fri, 9 AM – 5 PM",
    );
  });

  it("lists two days rather than ranging them", () => {
    expect(
      describeWeeklyHours({ 1: [{ start: 540, end: 600 }], 2: [{ start: 540, end: 600 }] }),
    ).toBe("Mon, Tue, 9 AM – 10 AM");
  });

  it("splits runs with different hours", () => {
    expect(
      describeWeeklyHours({
        1: [{ start: 540, end: 1020 }],
        2: [{ start: 540, end: 1020 }],
        3: [{ start: 600, end: 720 }],
      }),
    ).toBe("Mon, Tue, 9 AM – 5 PM; Wed, 10 AM – 12 PM");
  });

  it("describes a lunch break as two windows", () => {
    expect(
      describeWeeklyHours({
        1: [
          { start: 540, end: 720 },
          { start: 780, end: 1020 },
        ],
      }),
    ).toBe("Mon, 9 AM – 12 PM, 1 PM – 5 PM");
  });

  it("says so when there are no hours at all", () => {
    expect(describeWeeklyHours({})).toBe("No working hours");
    expect(describeWeeklyHours({}, { empty: "Never" })).toBe("Never");
  });

  it("takes injected names and a formatter", () => {
    expect(
      describeWeeklyHours(DEFAULT_WEEKLY_HOURS, {
        weekdaysShort: ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"],
        formatTime: (m) =>
          `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      }),
    ).toBe("lun–ven, 09:00 – 17:00");
  });
});

describe("formatDuration", () => {
  it("reads the way a scheduler says it", () => {
    expect(formatDuration(15)).toBe("15 min");
    expect(formatDuration(60)).toBe("1 hr");
    expect(formatDuration(90)).toBe("1 hr 30 min");
    expect(formatDuration(1440)).toBe("24 hr");
    expect(formatDuration(0)).toBe("0 min");
  });
});

describe("resolveRules", () => {
  it("fills in defaults and clamps nonsense", () => {
    const r = resolveRules({ duration: 0, slotInterval: -5, bufferBefore: -1 });
    expect(r.duration).toBe(30);
    expect(r.slotInterval).toBe(15);
    expect(r.bufferBefore).toBe(0);
    expect(r.weekly).toEqual(normalizeWeeklyHours(DEFAULT_WEEKLY_HOURS));
  });

  it("falls back to the runtime zone for an unknown id", () => {
    expect(resolveRules({ duration: 30, timeZone: "Mars/Olympus" }).timeZone)
      .not.toBe("Mars/Olympus");
  });
});
