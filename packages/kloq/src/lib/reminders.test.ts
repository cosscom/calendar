import { describe, expect, it } from "vitest";
import {
  addReminder,
  DEFAULT_REMINDER,
  describeReminder,
  describeReminders,
  formatReminderOffset,
  isAllDayBase,
  MAX_MINUTES_BEFORE,
  MAX_REMINDERS,
  MINUTES_PER_DAY,
  MINUTES_PER_WEEK,
  nextReminderAcross,
  nextReminderAt,
  normalizeReminder,
  normalizeReminders,
  parseReminderAmount,
  reminderBaseTime,
  REMINDER_PRESETS,
  reminderTimes,
  removeReminder,
  replaceReminder,
  splitReminderUnit,
} from "./reminders";
import { formatInstant, type CalEvent, type Reminder } from "./calendar-types";

/* ── fixtures ─────────────────────────────────────────────────────────── */

/** A local wall-clock instant, so tests read as the times a user would see. */
const at = (y: number, mo: number, d: number, h: number, mi = 0) =>
  formatInstant(new Date(y, mo - 1, d, h, mi));

const ms = (y: number, mo: number, d: number, h: number, mi = 0) =>
  new Date(y, mo - 1, d, h, mi).getTime();

const timed = (
  reminders?: Reminder[],
  start = at(2026, 8, 7, 10, 0),
): CalEvent => ({
  id: "e",
  title: "Meeting",
  color: "blue",
  start,
  end: at(2026, 8, 7, 11, 0),
  reminders,
});

const allDay = (reminders?: Reminder[]): CalEvent => ({
  id: "a",
  title: "OOO",
  color: "rose",
  allDay: true,
  start: "2026-08-07",
  end: "2026-08-08",
  reminders,
});

/* ── normalisation ────────────────────────────────────────────────────── */

describe("normalizeReminder", () => {
  it("keeps a plain offset and drops the default method", () => {
    expect(normalizeReminder({ minutesBefore: 10 })).toEqual({ minutesBefore: 10 });
    expect(normalizeReminder({ minutesBefore: 10, method: "popup" })).toEqual({
      minutesBefore: 10,
    });
  });

  it("keeps a non-default method", () => {
    expect(normalizeReminder({ minutesBefore: 30, method: "email" })).toEqual({
      minutesBefore: 30,
      method: "email",
    });
  });

  it("rounds to whole minutes", () => {
    expect(normalizeReminder({ minutesBefore: 10.4 })).toEqual({ minutesBefore: 10 });
    expect(normalizeReminder({ minutesBefore: 10.6 })).toEqual({ minutesBefore: 11 });
  });

  it("allows zero and negative (after) offsets", () => {
    expect(normalizeReminder({ minutesBefore: 0 })).toEqual({ minutesBefore: 0 });
    expect(normalizeReminder({ minutesBefore: -15 })).toEqual({ minutesBefore: -15 });
  });

  it("rejects nothing, non-numbers, NaN, Infinity and out-of-bounds", () => {
    expect(normalizeReminder(undefined)).toBeNull();
    expect(normalizeReminder(null)).toBeNull();
    expect(normalizeReminder({ minutesBefore: NaN })).toBeNull();
    expect(normalizeReminder({ minutesBefore: Infinity })).toBeNull();
    expect(normalizeReminder({ minutesBefore: "10" } as unknown as Reminder)).toBeNull();
    expect(normalizeReminder({ minutesBefore: MAX_MINUTES_BEFORE + 1 })).toBeNull();
    expect(normalizeReminder({ minutesBefore: -MAX_MINUTES_BEFORE - 1 })).toBeNull();
    expect(normalizeReminder({ minutesBefore: MAX_MINUTES_BEFORE })).not.toBeNull();
  });
});

describe("normalizeReminders", () => {
  it("is empty for nothing", () => {
    expect(normalizeReminders(undefined)).toEqual([]);
    expect(normalizeReminders([])).toEqual([]);
  });

  it("sorts ascending by offset — reading order, not firing order", () => {
    expect(
      normalizeReminders([
        { minutesBefore: MINUTES_PER_DAY },
        { minutesBefore: 0 },
        { minutesBefore: 15 },
      ]),
    ).toEqual([
      { minutesBefore: 0 },
      { minutesBefore: 15 },
      { minutesBefore: MINUTES_PER_DAY },
    ]);
  });

  it("dedupes on offset + method, keeping both methods of one offset", () => {
    expect(
      normalizeReminders([
        { minutesBefore: 10 },
        { minutesBefore: 10, method: "popup" },
        { minutesBefore: 10, method: "email" },
      ]),
    ).toEqual([
      { minutesBefore: 10, method: "email" },
      { minutesBefore: 10 },
    ]);
  });

  it("drops invalid entries rather than the whole list", () => {
    expect(
      normalizeReminders([
        { minutesBefore: NaN },
        { minutesBefore: 5 },
        null as unknown as Reminder,
      ]),
    ).toEqual([{ minutesBefore: 5 }]);
  });

  it("caps at MAX_REMINDERS", () => {
    const many = Array.from({ length: MAX_REMINDERS + 3 }, (_, i) => ({
      minutesBefore: i + 1,
    }));
    expect(normalizeReminders(many)).toHaveLength(MAX_REMINDERS);
  });

  it("does not mutate its input", () => {
    const input = [{ minutesBefore: 30 }, { minutesBefore: 5 }];
    const copy = structuredClone(input);
    normalizeReminders(input);
    expect(input).toEqual(copy);
  });
});

describe("addReminder / removeReminder / replaceReminder", () => {
  it("adds and keeps the list canonical", () => {
    expect(addReminder([{ minutesBefore: 30 }], { minutesBefore: 5 })).toEqual([
      { minutesBefore: 5 },
      { minutesBefore: 30 },
    ]);
  });

  it("adds to an absent list", () => {
    expect(addReminder(undefined, DEFAULT_REMINDER)).toEqual([{ minutesBefore: 10 }]);
  });

  it("returns null when nothing would change", () => {
    expect(addReminder([{ minutesBefore: 10 }], { minutesBefore: 10 })).toBeNull();
    expect(addReminder([], { minutesBefore: NaN })).toBeNull();
    const full = Array.from({ length: MAX_REMINDERS }, (_, i) => ({
      minutesBefore: i + 1,
    }));
    expect(addReminder(full, { minutesBefore: 999 })).toBeNull();
  });

  it("removes by value, not by index", () => {
    const list = [{ minutesBefore: 5 }, { minutesBefore: 10, method: "email" as const }];
    expect(removeReminder(list, { minutesBefore: 10, method: "email" })).toEqual([
      { minutesBefore: 5 },
    ]);
    // same offset, different method — not the same reminder
    expect(removeReminder(list, { minutesBefore: 10 })).toEqual(
      normalizeReminders(list),
    );
  });

  it("replaces at an index and re-sorts", () => {
    expect(
      replaceReminder([{ minutesBefore: 5 }, { minutesBefore: 30 }], 1, {
        minutesBefore: 1,
      }),
    ).toEqual([{ minutesBefore: 1 }, { minutesBefore: 5 }]);
  });

  it("refuses a replacement that is a no-op, out of range, or a duplicate", () => {
    const list = [{ minutesBefore: 5 }, { minutesBefore: 30 }];
    expect(replaceReminder(list, 0, { minutesBefore: 5 })).toBeNull();
    expect(replaceReminder(list, 1, { minutesBefore: 5 })).toBeNull();
    expect(replaceReminder(list, 2, { minutesBefore: 7 })).toBeNull();
    expect(replaceReminder(list, -1, { minutesBefore: 7 })).toBeNull();
    expect(replaceReminder(list, 0, { minutesBefore: NaN })).toBeNull();
  });
});

/* ── human text ───────────────────────────────────────────────────────── */

describe("splitReminderUnit / formatReminderOffset", () => {
  it("picks the largest exact unit", () => {
    expect(splitReminderUnit(0)).toEqual({ amount: 0, unit: "minutes" });
    expect(splitReminderUnit(45)).toEqual({ amount: 45, unit: "minutes" });
    expect(splitReminderUnit(60)).toEqual({ amount: 1, unit: "hours" });
    expect(splitReminderUnit(120)).toEqual({ amount: 2, unit: "hours" });
    expect(splitReminderUnit(MINUTES_PER_DAY)).toEqual({ amount: 1, unit: "days" });
    expect(splitReminderUnit(MINUTES_PER_WEEK)).toEqual({ amount: 1, unit: "weeks" });
    expect(splitReminderUnit(3 * MINUTES_PER_DAY)).toEqual({ amount: 3, unit: "days" });
  });

  it("does not round an inexact amount into a prettier unit", () => {
    expect(splitReminderUnit(90)).toEqual({ amount: 90, unit: "minutes" });
    expect(formatReminderOffset(90)).toBe("90 minutes");
  });

  it("reads a negative offset by magnitude", () => {
    expect(splitReminderUnit(-60)).toEqual({ amount: 1, unit: "hours" });
  });

  it("singularises", () => {
    expect(formatReminderOffset(1)).toBe("1 minute");
    expect(formatReminderOffset(60)).toBe("1 hour");
    expect(formatReminderOffset(2 * MINUTES_PER_WEEK)).toBe("2 weeks");
  });
});

describe("describeReminder", () => {
  it("names the offsets a user sees", () => {
    expect(describeReminder({ minutesBefore: 0 })).toBe("At time of event");
    expect(describeReminder({ minutesBefore: 10 })).toBe("10 minutes before");
    expect(describeReminder({ minutesBefore: 60 })).toBe("1 hour before");
    expect(describeReminder({ minutesBefore: MINUTES_PER_DAY })).toBe("1 day before");
    expect(describeReminder({ minutesBefore: MINUTES_PER_WEEK })).toBe("1 week before");
  });

  it("reads a negative offset as 'after'", () => {
    expect(describeReminder({ minutesBefore: -5 })).toBe("5 minutes after");
  });

  it("mentions the method only when asked, and only when non-default", () => {
    const email = { minutesBefore: 10, method: "email" as const };
    expect(describeReminder(email)).toBe("10 minutes before");
    expect(describeReminder(email, { withMethod: true })).toBe(
      "10 minutes before · email",
    );
    expect(
      describeReminder({ minutesBefore: 10, method: "popup" }, { withMethod: true }),
    ).toBe("10 minutes before");
  });

  it("describes every preset without falling back", () => {
    for (const p of REMINDER_PRESETS) {
      expect(describeReminder({ minutesBefore: p.minutesBefore })).toBe(p.label);
    }
  });
});

describe("describeReminders", () => {
  it("collapses to a count past one", () => {
    expect(describeReminders(undefined)).toBe("No reminders");
    expect(describeReminders([{ minutesBefore: 10 }])).toBe("10 minutes before");
    expect(
      describeReminders([{ minutesBefore: 10 }, { minutesBefore: 60 }]),
    ).toBe("2 reminders");
  });

  it("counts what survives normalisation, not what was passed", () => {
    expect(
      describeReminders([{ minutesBefore: 10 }, { minutesBefore: 10 }]),
    ).toBe("10 minutes before");
  });
});

describe("parseReminderAmount", () => {
  it("multiplies by the unit", () => {
    expect(parseReminderAmount("15", "minutes")).toBe(15);
    expect(parseReminderAmount("2", "hours")).toBe(120);
    expect(parseReminderAmount("3", "days")).toBe(3 * MINUTES_PER_DAY);
    expect(parseReminderAmount(" 1 ", "weeks")).toBe(MINUTES_PER_WEEK);
    expect(parseReminderAmount("0", "minutes")).toBe(0);
  });

  it("rejects anything that isn't a whole non-negative amount in range", () => {
    expect(parseReminderAmount("", "minutes")).toBeNull();
    expect(parseReminderAmount("-5", "minutes")).toBeNull();
    expect(parseReminderAmount("1.5", "hours")).toBeNull();
    expect(parseReminderAmount("ten", "minutes")).toBeNull();
    expect(parseReminderAmount("99", "weeks")).toBeNull();
  });
});

/* ── fire times: the seam ─────────────────────────────────────────────── */

describe("reminderTimes", () => {
  it("subtracts the offset from the event's own instant", () => {
    const times = reminderTimes(timed([{ minutesBefore: 10 }, { minutesBefore: 0 }]));
    expect(times.map((t) => t.at)).toEqual([ms(2026, 8, 7, 9, 50), ms(2026, 8, 7, 10, 0)]);
  });

  it("is ordered earliest first — firing order, unlike the stored list", () => {
    const times = reminderTimes(
      timed([{ minutesBefore: 5 }, { minutesBefore: MINUTES_PER_DAY }]),
    );
    expect(times.map((t) => t.reminder.minutesBefore)).toEqual([MINUTES_PER_DAY, 5]);
  });

  it("puts a negative offset after the event", () => {
    const [only] = reminderTimes(timed([{ minutesBefore: -30 }]));
    expect(only.at).toBe(ms(2026, 8, 7, 10, 30));
  });

  it("reads an all-day event off LOCAL midnight of its start date", () => {
    const times = reminderTimes(allDay([{ minutesBefore: MINUTES_PER_DAY }]));
    expect(times[0].at).toBe(ms(2026, 8, 6, 0, 0));
    expect(isAllDayBase(allDay())).toBe(true);
    expect(isAllDayBase(timed())).toBe(false);
    expect(reminderBaseTime(allDay())).toBe(ms(2026, 8, 7, 0, 0));
  });

  it("takes an explicit list — a calendar-level default, unwritten to the event", () => {
    const event = timed(undefined);
    expect(reminderTimes(event)).toEqual([]);
    expect(reminderTimes(event, [{ minutesBefore: 15 }])[0].at).toBe(
      ms(2026, 8, 7, 9, 45),
    );
  });

  it("is empty for an unparseable instant", () => {
    expect(reminderTimes(timed([{ minutesBefore: 5 }], "not a date"))).toEqual([]);
  });
});

describe("nextReminderAt", () => {
  const event = timed([{ minutesBefore: 60 }, { minutesBefore: 10 }]);

  it("returns the soonest reminder still ahead", () => {
    const next = nextReminderAt(event, undefined, ms(2026, 8, 7, 8, 0));
    expect(next?.reminder.minutesBefore).toBe(60);
    expect(next?.at).toBe(ms(2026, 8, 7, 9, 0));
  });

  it("skips ones that have already come due", () => {
    const next = nextReminderAt(event, undefined, ms(2026, 8, 7, 9, 30));
    expect(next?.reminder.minutesBefore).toBe(10);
  });

  it("treats a reminder due exactly now as past — strictly after", () => {
    const next = nextReminderAt(event, undefined, ms(2026, 8, 7, 9, 0));
    expect(next?.reminder.minutesBefore).toBe(10);
  });

  it("is null once they're all behind, and for an event with none", () => {
    expect(nextReminderAt(event, undefined, ms(2026, 8, 7, 12, 0))).toBeNull();
    expect(nextReminderAt(timed(), undefined, ms(2026, 8, 7, 0, 0))).toBeNull();
  });

  it("accepts a Date as well as epoch ms", () => {
    expect(nextReminderAt(event, undefined, new Date(ms(2026, 8, 7, 8, 0)))?.at).toBe(
      ms(2026, 8, 7, 9, 0),
    );
  });
});

describe("nextReminderAcross", () => {
  const a: CalEvent = { ...timed([{ minutesBefore: 10 }]), id: "a" };
  const b: CalEvent = {
    ...timed([{ minutesBefore: 30 }], at(2026, 8, 7, 9, 0)),
    id: "b",
  };

  it("finds the soonest across the whole calendar", () => {
    const next = nextReminderAcross([a, b], ms(2026, 8, 7, 0, 0));
    expect(next?.event.id).toBe("b");
    expect(next?.at).toBe(ms(2026, 8, 7, 8, 30));
  });

  it("applies defaults only to events that carry none", () => {
    const bare: CalEvent = { ...timed(undefined), id: "bare" };
    // a's own 10-minute reminder is unaffected by the default; bare's is the
    // day before, so it's the one that comes due first
    const next = nextReminderAcross([a, bare], ms(2026, 8, 5, 0, 0), [
      { minutesBefore: MINUTES_PER_DAY },
    ]);
    expect(next?.event.id).toBe("bare");
    expect(next?.at).toBe(ms(2026, 8, 6, 10, 0));
  });

  it("is null for an empty calendar", () => {
    expect(nextReminderAcross([], ms(2026, 8, 7, 0, 0))).toBeNull();
  });
});
