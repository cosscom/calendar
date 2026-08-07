import { describe, expect, it } from "vitest";
import {
  formatInstant,
  toDateOnlyString,
  type CalEvent,
} from "./calendar-types";
import {
  allDayDisplayEnd,
  formatDurationShort,
  formatEventWhen,
  formatWhen,
  searchEvents,
} from "./event-search";

/* Every date is built with the local `Date(y, m, d, …)` constructor and
   serialised through `formatInstant`, so the suite is timezone-agnostic. */
const NOW = new Date(2026, 7, 7, 10, 0); // Fri 7 Aug 2026, 10:00 local

const timed = (
  id: string,
  title: string,
  day: number,
  hour: number,
  extra: Partial<CalEvent> = {},
): CalEvent =>
  ({
    id,
    title,
    color: "blue",
    start: formatInstant(new Date(2026, 7, day, hour, 0)),
    end: formatInstant(new Date(2026, 7, day, hour + 1, 0)),
    ...extra,
  }) as CalEvent;

const allDay = (id: string, title: string, day: number, days = 1): CalEvent => ({
  id,
  title,
  color: "blue",
  allDay: true,
  start: toDateOnlyString(new Date(2026, 7, day)),
  // stored end is EXCLUSIVE
  end: toDateOnlyString(new Date(2026, 7, day + days)),
});

describe("searchEvents", () => {
  const events: CalEvent[] = [
    timed("a", "Standup", 7, 9),
    timed("b", "Design review", 12, 14, { location: "Padella" }),
    timed("c", "Lunch with Sam", 8, 13, {
      attendees: [{ email: "sam@acme.com" }],
      description: "at the usual place",
    }),
    allDay("d", "Offsite", 20, 3),
  ];

  it("returns nothing for a blank query", () => {
    expect(searchEvents(events, "   ")).toEqual([]);
  });

  it("finds events anywhere in the store, not just this week", () => {
    const ids = searchEvents(events, "offsite", { now: NOW }).map(
      (r) => r.event.id,
    );
    expect(ids).toEqual(["d"]);
  });

  it("requires every token to match (AND)", () => {
    expect(searchEvents(events, "design review", { now: NOW })).toHaveLength(1);
    expect(searchEvents(events, "design standup", { now: NOW })).toEqual([]);
  });

  it("matches location, attendee and description", () => {
    expect(searchEvents(events, "padella", { now: NOW })[0].event.id).toBe("b");
    expect(searchEvents(events, "sam@acme", { now: NOW })[0].event.id).toBe("c");
    expect(searchEvents(events, "usual", { now: NOW })[0].event.id).toBe("c");
  });

  it("ranks a title hit above a description hit", () => {
    const list: CalEvent[] = [
      timed("desc", "Something else", 7, 15, { description: "yoga" }),
      timed("title", "Yoga", 7, 16),
    ];
    expect(searchEvents(list, "yoga", { now: NOW }).map((r) => r.event.id)).toEqual(
      ["title", "desc"],
    );
  });

  it("breaks ties by proximity to now", () => {
    const list: CalEvent[] = [
      timed("far", "Sync", 25, 9),
      timed("near", "Sync", 7, 14),
      timed("mid", "Sync", 10, 9),
    ];
    expect(searchEvents(list, "sync", { now: NOW }).map((r) => r.event.id)).toEqual(
      ["near", "mid", "far"],
    );
  });

  it("honours the limit", () => {
    const list = Array.from({ length: 20 }, (_, i) =>
      timed(`e${i}`, `Sync ${i}`, 7 + (i % 5), 9),
    );
    expect(searchEvents(list, "sync", { now: NOW })).toHaveLength(8);
    expect(searchEvents(list, "sync", { now: NOW, limit: 3 })).toHaveLength(3);
  });

  it("is case- and diacritic-insensitive", () => {
    const list = [timed("x", "Café standup", 7, 9)];
    expect(searchEvents(list, "CAFE", { now: NOW })).toHaveLength(1);
  });
});

describe("formatDurationShort", () => {
  it("formats minutes, hours and both", () => {
    expect(formatDurationShort(30)).toBe("30m");
    expect(formatDurationShort(60)).toBe("1h");
    expect(formatDurationShort(90)).toBe("1h 30m");
    expect(formatDurationShort(0)).toBe("0m");
  });
});

describe("formatWhen", () => {
  it("shows day, range and duration for a timed event", () => {
    const s = new Date(2026, 7, 7, 13, 0);
    const e = new Date(2026, 7, 7, 14, 30);
    expect(formatWhen(s, e, false, NOW)).toBe(
      "Fri, Aug 7 · 1 PM – 2:30 PM · 1h 30m",
    );
  });

  it("names the end day when the event crosses midnight", () => {
    const s = new Date(2026, 7, 7, 22, 0);
    const e = new Date(2026, 7, 8, 1, 0);
    expect(formatWhen(s, e, false, NOW)).toContain("(Sat, Aug 8)");
  });

  it("says All day, and spans days when it should", () => {
    const s = new Date(2026, 7, 7);
    expect(formatWhen(s, s, true, NOW)).toBe("Fri, Aug 7 · All day");
    expect(formatWhen(s, new Date(2026, 7, 9), true, NOW)).toBe(
      "Fri, Aug 7 – Sun, Aug 9 · All day",
    );
  });

  it("includes the year only when it isn't the current one", () => {
    const s = new Date(2027, 0, 4, 9, 0);
    expect(formatWhen(s, new Date(2027, 0, 4, 10, 0), false, NOW)).toContain(
      "2027",
    );
  });
});

describe("allDayDisplayEnd", () => {
  it("converts an exclusive end to the last covered day", () => {
    const start = new Date(2026, 7, 7).getTime();
    const end = new Date(2026, 7, 10).getTime();
    expect(allDayDisplayEnd(start, end).getDate()).toBe(9);
  });

  it("never runs backwards past its own start", () => {
    const start = new Date(2026, 7, 7).getTime();
    expect(allDayDisplayEnd(start, start).getTime()).toBe(start);
  });
});

describe("formatEventWhen", () => {
  it("reads the exclusive stored end as an inclusive label", () => {
    expect(formatEventWhen(allDay("d", "Offsite", 7, 1), NOW)).toBe(
      "Fri, Aug 7 · All day",
    );
    expect(formatEventWhen(allDay("d", "Offsite", 7, 3), NOW)).toBe(
      "Fri, Aug 7 – Sun, Aug 9 · All day",
    );
  });

  it("formats a timed event", () => {
    expect(formatEventWhen(timed("a", "Standup", 7, 9), NOW)).toBe(
      "Fri, Aug 7 · 9 AM – 10 AM · 1h",
    );
  });

  it("returns an empty string for an unparseable instant", () => {
    expect(
      formatEventWhen(
        { id: "x", title: "?", color: "blue", start: "nope", end: "nope" },
        NOW,
      ),
    ).toBe("");
  });
});
