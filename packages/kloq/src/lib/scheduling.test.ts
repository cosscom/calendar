import { describe, expect, it } from "vitest";
import {
  createSchedulingLink,
  decodeSchedulingLink,
  decodeWeeklyHours,
  describeSchedulingLink,
  encodeSchedulingLink,
  encodeWeeklyHours,
  instantToDateOnly,
  linkTimeZone,
  nextDay,
  parseSchedulingLinkUrl,
  previousDay,
  schedulingLinkUrl,
  schedulingProblem,
  schedulingRange,
  schedulingRules,
  schedulingSlots,
  DEFAULT_SCHEDULING_LINK,
  type SchedulingLink,
} from "./scheduling";
import { DEFAULT_WEEKLY_HOURS } from "./availability";
import type { CalEvent } from "./calendar-types";

const ZONE = "Europe/London";

const utc = (y: number, m: number, d: number, h = 0, mi = 0) =>
  new Date(Date.UTC(y, m - 1, d, h, mi)).toISOString();

/** BST wall time in August 2026 as a UTC instant. */
const bst = (day: number, hour: number, minute = 0) =>
  utc(2026, 8, day, hour - 1, minute);

const wall = (t: number) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(t));

let counter = 0;
const ev = (start: string, end: string, extra: Partial<CalEvent> = {}): CalEvent =>
  ({ id: `e${++counter}`, title: "Busy", color: "blue", start, end, ...extra }) as CalEvent;

const link = (over: Partial<SchedulingLink> = {}): SchedulingLink =>
  createSchedulingLink({ id: "l1", timeZone: ZONE, ...over });

/* ── the model ────────────────────────────────────────────────────────── */

describe("createSchedulingLink", () => {
  it("fills in the defaults", () => {
    const l = createSchedulingLink({ id: "x" });
    expect(l.id).toBe("x");
    expect(l.kind).toBe("recurring");
    expect(l.duration).toBe(30);
    expect(l.window).toEqual({ kind: "rolling", days: 14 });
    expect(l.weekly).toEqual(DEFAULT_WEEKLY_HOURS);
  });

  it("generates an id when the host has none", () => {
    const a = createSchedulingLink();
    const b = createSchedulingLink();
    expect(a.id).toBeTruthy();
    expect(a.id).not.toBe(b.id);
  });

  it("does not let an explicit `undefined` id clobber the generated one", () => {
    expect(createSchedulingLink({ id: undefined }).id).toBeTruthy();
  });

  it("clamps nonsense rather than throwing", () => {
    expect(createSchedulingLink({ duration: 0 }).duration).toBe(30);
    expect(createSchedulingLink({ duration: -5 }).duration).toBe(30);
    expect(createSchedulingLink({ title: "   " }).title).toBe(
      DEFAULT_SCHEDULING_LINK.title,
    );
  });

  it("drops an unknown time zone instead of failing later", () => {
    expect(createSchedulingLink({ timeZone: "Mars/Olympus" }).timeZone).toBeUndefined();
    expect(createSchedulingLink({ timeZone: ZONE }).timeZone).toBe(ZONE);
  });

  it("falls back to a rolling window when a range is malformed", () => {
    const l = createSchedulingLink({
      window: { kind: "range", start: "nope", end: "2026-08-20" },
    });
    expect(l.window).toEqual({ kind: "rolling", days: 14 });
  });

  it("normalises working hours on the way in", () => {
    const l = createSchedulingLink({
      weekly: { 1: [{ start: 720, end: 1020 }, { start: 540, end: 720 }] },
    });
    expect(l.weekly[1]).toEqual([{ start: 540, end: 1020 }]);
  });

  it("linkTimeZone is always a real zone", () => {
    expect(linkTimeZone(link())).toBe(ZONE);
    expect(linkTimeZone(createSchedulingLink({}))).toBeTruthy();
  });

  it("schedulingRules mirrors the link", () => {
    const l = link({ duration: 45, bufferBefore: 10, maxPerDay: 3 });
    expect(schedulingRules(l)).toMatchObject({
      duration: 45,
      bufferBefore: 10,
      maxPerDay: 3,
      timeZone: ZONE,
    });
  });
});

/* ── the bookable range ───────────────────────────────────────────────── */

describe("schedulingRange", () => {
  it("a rolling window starts now and ends at midnight N days out", () => {
    const r = schedulingRange(link({ window: { kind: "rolling", days: 3 } }), bst(10, 14));
    expect(r.start).toBe(new Date(bst(10, 14)).getTime());
    expect(wall(r.end)).toBe("13, 00:00");
  });

  it("a range window is [start 00:00, end 00:00) with an exclusive end", () => {
    const r = schedulingRange(
      link({ window: { kind: "range", start: "2026-08-10", end: "2026-08-12" } }),
      bst(1, 0),
    );
    expect(wall(r.start)).toBe("10, 00:00");
    expect(wall(r.end)).toBe("12, 00:00");
  });

  it("clips a range that has partly gone by", () => {
    const r = schedulingRange(
      link({ window: { kind: "range", start: "2026-08-10", end: "2026-08-12" } }),
      bst(11, 9),
    );
    expect(wall(r.start)).toBe("11, 09:00");
  });

  it("an entirely past range is empty, not negative", () => {
    const r = schedulingRange(
      link({ window: { kind: "range", start: "2026-08-01", end: "2026-08-02" } }),
      bst(20, 9),
    );
    expect(r.end).toBe(r.start);
  });

  it("instantToDateOnly reads the link's wall clock", () => {
    // 23:30 UTC is already the next day in London during BST
    expect(instantToDateOnly(utc(2026, 8, 10, 23, 30), ZONE)).toBe("2026-08-11");
  });
});

/* ── slots ────────────────────────────────────────────────────────────── */

describe("schedulingSlots", () => {
  it("computes real availability against real events", () => {
    const l = link({
      duration: 30,
      slotInterval: 30,
      minimumNotice: 0,
      window: { kind: "range", start: "2026-08-10", end: "2026-08-11" },
    });
    const slots = schedulingSlots(l, {
      now: bst(10, 0),
      events: [ev(bst(10, 9), bst(10, 12))],
    });
    expect(wall(slots[0].start)).toBe("10, 12:00");
    expect(slots).toHaveLength(10); // 12:00 → 17:00
  });

  it("returns nothing when the window has collapsed", () => {
    const l = link({ window: { kind: "range", start: "2026-08-01", end: "2026-08-02" } });
    expect(schedulingSlots(l, { now: bst(20, 9) })).toEqual([]);
  });

  it("honours minimum notice through the link", () => {
    const l = link({
      minimumNotice: 24 * 60,
      slotInterval: 60,
      window: { kind: "rolling", days: 5 },
    });
    const first = schedulingSlots(l, { now: bst(10, 9), events: [], limit: 1 })[0];
    expect(wall(first.start)).toBe("11, 09:00");
  });
});

describe("schedulingProblem", () => {
  it("is null for a workable link", () => {
    expect(schedulingProblem(link())).toBeNull();
  });

  it("catches a week with no hours", () => {
    expect(schedulingProblem(link({ weekly: {} }))).toMatch(/No working hours/);
  });

  it("catches a meeting that fits in no window", () => {
    expect(
      schedulingProblem(link({ duration: 240, weekly: { 1: [{ start: 540, end: 600 }] } })),
    ).toMatch(/doesn't fit/);
  });

  it("catches an inverted date range", () => {
    const l = link();
    // bypass createSchedulingLink's normalisation to model a hand-built link
    const inverted: SchedulingLink = {
      ...l,
      window: { kind: "range", start: "2026-08-20", end: "2026-08-10" },
    };
    expect(schedulingProblem(inverted)).toMatch(/ends before it starts/);
  });
});

/* ── serialisation ────────────────────────────────────────────────────── */

describe("encodeWeeklyHours / decodeWeeklyHours", () => {
  it("groups days that share a window", () => {
    expect(encodeWeeklyHours(DEFAULT_WEEKLY_HOURS)).toBe("1,2,3,4,5:540-1020");
  });

  it("splits days with different windows", () => {
    expect(
      encodeWeeklyHours({
        1: [{ start: 540, end: 1020 }],
        6: [{ start: 600, end: 720 }],
      }),
    ).toBe("1:540-1020;6:600-720");
  });

  it("round-trips a lunch break", () => {
    const weekly = {
      1: [
        { start: 540, end: 720 },
        { start: 780, end: 1020 },
      ],
    };
    expect(decodeWeeklyHours(encodeWeeklyHours(weekly))).toEqual(weekly);
  });

  it("skips garbage groups instead of throwing", () => {
    expect(decodeWeeklyHours("banana")).toEqual({});
    expect(decodeWeeklyHours("9:540-1020")).toEqual({});
    expect(decodeWeeklyHours("1:abc-def")).toEqual({});
    expect(decodeWeeklyHours("1:540-1020;garbage")).toEqual({
      1: [{ start: 540, end: 1020 }],
    });
  });
});

describe("encodeSchedulingLink / decodeSchedulingLink", () => {
  it("omits everything that matches the default", () => {
    const encoded = encodeSchedulingLink(
      createSchedulingLink({ id: "abc", title: "Chat" }),
    );
    expect(encoded).toBe("id=abc&t=Chat");
  });

  it("round-trips a fully-specified link", () => {
    const l = createSchedulingLink({
      id: "abc",
      title: "Design review",
      kind: "one-off",
      duration: 45,
      window: { kind: "range", start: "2026-08-10", end: "2026-08-21" },
      weekly: { 2: [{ start: 600, end: 780 }], 4: [{ start: 600, end: 780 }] },
      slotInterval: 20,
      bufferBefore: 10,
      bufferAfter: 15,
      minimumNotice: 240,
      maxPerDay: 2,
      timeZone: "America/New_York",
      calendarId: "work-main",
      location: "Google Meet",
    });
    expect(decodeSchedulingLink(encodeSchedulingLink(l))).toEqual(l);
  });

  it("round-trips through a URL", () => {
    const l = link({ title: "Coffee ☕", duration: 15 });
    const url = schedulingLinkUrl("https://cal.com/sean", l);
    expect(url.startsWith("https://cal.com/sean?")).toBe(true);
    expect(parseSchedulingLinkUrl(url)).toEqual(l);
  });

  it("is stable — the same link always encodes to the same string", () => {
    const l = link({ title: "Sync", duration: 45, bufferAfter: 10 });
    expect(encodeSchedulingLink(l)).toBe(encodeSchedulingLink({ ...l }));
  });

  it("preserves an existing query and hash on the base", () => {
    const url = schedulingLinkUrl("/book?ref=email#top", link({ title: "Hi" }));
    expect(url).toContain("ref=email");
    expect(url.endsWith("#top")).toBe(true);
    expect(parseSchedulingLinkUrl(url)?.title).toBe("Hi");
  });

  it("replaces its own params rather than duplicating them", () => {
    const first = schedulingLinkUrl("/book", link({ title: "One" }));
    const second = schedulingLinkUrl(first, link({ title: "Two" }));
    expect(second.match(/[?&]t=/g)).toHaveLength(1);
    expect(parseSchedulingLinkUrl(second)?.title).toBe("Two");
  });

  it("returns null for a query with nothing link-shaped in it", () => {
    expect(decodeSchedulingLink("")).toBeNull();
    expect(decodeSchedulingLink("?ref=email")).toBeNull();
    expect(parseSchedulingLinkUrl("/book")).toBeNull();
  });

  it("survives a truncated URL by falling back per field", () => {
    const l = decodeSchedulingLink("id=abc&d=banana&w=r&h=&n=");
    expect(l).not.toBeNull();
    expect(l!.duration).toBe(30);
    expect(l!.window).toEqual({ kind: "rolling", days: 14 });
    expect(l!.weekly).toEqual(DEFAULT_WEEKLY_HOURS);
  });

  it("accepts a leading question mark", () => {
    expect(decodeSchedulingLink("?id=abc&t=Hi")?.title).toBe("Hi");
  });

  it("keeps a one-off kind across the wire", () => {
    const l = link({ kind: "one-off" });
    expect(decodeSchedulingLink(encodeSchedulingLink(l))?.kind).toBe("one-off");
  });
});

/* ── description ──────────────────────────────────────────────────────── */

describe("describeSchedulingLink", () => {
  it("summarises the default link", () => {
    expect(describeSchedulingLink(link())).toBe(
      "30 min · Mon–Fri, 9 AM – 5 PM · next 14 days · 1 hr notice",
    );
  });

  it("names the last day of a fixed range, not the exclusive end", () => {
    expect(
      describeSchedulingLink(
        link({
          minimumNotice: 0,
          kind: "one-off",
          window: { kind: "range", start: "2026-08-10", end: "2026-08-21" },
        }),
      ),
    ).toBe("30 min · Mon–Fri, 9 AM – 5 PM · 10 Aug 2026 – 20 Aug 2026 · one-off");
  });

  it("says nothing about zero buffers and no cap", () => {
    const s = describeSchedulingLink(link({ minimumNotice: 0 }));
    expect(s).not.toMatch(/buffer/);
    expect(s).not.toMatch(/notice/);
    expect(s).not.toMatch(/max/);
  });

  it("collapses matching buffers", () => {
    expect(
      describeSchedulingLink(
        link({ minimumNotice: 0, bufferBefore: 15, bufferAfter: 15 }),
      ),
    ).toMatch(/15 min buffer either side/);
  });

  it("lists mismatched buffers separately", () => {
    const s = describeSchedulingLink(
      link({ minimumNotice: 0, bufferBefore: 5, bufferAfter: 30 }),
    );
    expect(s).toMatch(/5 min buffer before/);
    expect(s).toMatch(/30 min buffer after/);
  });

  it("reports a per-day cap", () => {
    expect(describeSchedulingLink(link({ minimumNotice: 0, maxPerDay: 1 }))).toMatch(
      /1 per day max/,
    );
    expect(describeSchedulingLink(link({ minimumNotice: 0, maxPerDay: 4 }))).toMatch(
      /4 per day max/,
    );
  });

  it("says 'today only' for a one-day rolling window", () => {
    expect(
      describeSchedulingLink(link({ minimumNotice: 0, window: { kind: "rolling", days: 1 } })),
    ).toMatch(/today only/);
  });

  it("takes injected names and a separator", () => {
    expect(
      describeSchedulingLink(link({ minimumNotice: 0 }), {
        weekdaysShort: ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"],
        separator: " | ",
      }),
    ).toBe("30 min | lun–ven, 9 AM – 5 PM | next 14 days");
  });
});

describe("previousDay / nextDay", () => {
  it("crosses month and year boundaries", () => {
    expect(previousDay("2026-09-01")).toBe("2026-08-31");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(previousDay("2026-03-01")).toBe("2026-02-28");
  });

  it("passes through anything that isn't a date", () => {
    expect(previousDay("banana")).toBe("banana");
    expect(nextDay("")).toBe("");
  });
});
