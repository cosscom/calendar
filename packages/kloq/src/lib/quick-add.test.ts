import { describe, expect, it } from "vitest";
import { parseQuickAdd, type QuickAddResult, type QuickAddToken } from "./quick-add";

/**
 * Every test passes an explicit `now`, so nothing here depends on the wall
 * clock. Dates are built with the local `Date(y, m, d, h, min)` constructor —
 * same as the rest of the suite — which is what makes the file timezone-
 * agnostic: both sides of every assertion are anchored to the same local zone.
 *
 * The one thing that is *not* portable is asserting a wall-clock time that DST
 * skips (01:00–03:00 on a spring-forward Sunday, and midnight in the handful of
 * zones that transition there). The DST block below therefore asserts calendar
 * dates and elapsed minutes, never a local hour inside a transition window.
 */

/** 1-based month, for readability at the call site. */
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0);

/** Friday 7 Aug 2026, 10:12 — the default "now" for most cases. */
const FRI = local(2026, 8, 7, 10, 12);
/** Monday 3 Aug 2026, 09:00. */
const MON = local(2026, 8, 3, 9, 0);

const parse = (input: string, now: Date = FRI, opts?: Parameters<typeof parseQuickAdd>[2]) =>
  parseQuickAdd(input, now, opts);

/** `[start, end]` as a pair, for one-line range assertions. */
const span = (r: QuickAddResult) => [r.start, r.end];

/** Token spans reduced to `kind:text@start-end`. */
const summary = (tokens: QuickAddToken[]) =>
  tokens.map((t) => `${t.kind}:${t.text}@${t.start}-${t.end}`);
const tokenSummary = (r: QuickAddResult) => summary(r.tokens);
const ignoredSummary = (r: QuickAddResult) => summary(r.ignored);

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** `2026-08-08 15:00 → 2026-08-08 16:00`, or `2026-08-08 all day`. */
const when = (r: QuickAddResult) =>
  r.allDay
    ? `${isoDay(r.start!)} all day`
    : `${isoDay(r.start!)} ${hm(r.start!)} → ${isoDay(r.end!)} ${hm(r.end!)}`;
const kinds = (tokens: QuickAddToken[]) => tokens.map((t) => `${t.kind}:${t.text}`).join(" | ");

/* -------------------------------------------------------------------------- */

describe("empty and adversarial input", () => {
  it("returns a null draft for an empty string", () => {
    const r = parse("");
    expect(r).toEqual({
      title: "",
      start: null,
      end: null,
      allDay: false,
      durationMin: null,
      attendees: [],
      location: null,
      confidence: "none",
      tokens: [],
      ignored: [],
    });
  });

  it("treats whitespace-only input as empty", () => {
    expect(parse("   \t \n ").start).toBeNull();
    expect(parse("   ").confidence).toBe("none");
  });

  it("keeps a pure title intact and reports no confidence", () => {
    const r = parse("book flight");
    expect(r.title).toBe("book flight");
    expect(r.confidence).toBe("none");
    expect(r.tokens).toEqual([]);
  });

  it("still proposes a usable slot when nothing is recognised", () => {
    const r = parse("book flight");
    expect(span(r)).toEqual([local(2026, 8, 7, 10, 30), local(2026, 8, 7, 11, 0)]);
    expect(r.allDay).toBe(false);
    expect(r.durationMin).toBe(30);
  });

  it("does not invent a location out of stacked prepositions", () => {
    const r = parse("at at at");
    expect(r.location).toBeNull();
    expect(r.confidence).toBe("none");
    expect(r.title).toBe("at at at");
  });

  it("survives punctuation soup", () => {
    const r = parse("!!! ... ???");
    expect(r.confidence).toBe("none");
    expect(r.start).not.toBeNull();
  });

  it("ignores an out-of-range clock time", () => {
    expect(parse("code 99:99").tokens).toEqual([]);
    expect(parse("code 25:00").tokens).toEqual([]);
  });

  it("ignores an impossible calendar date", () => {
    expect(parse("trip Feb 31").tokens.some((t) => t.kind === "date")).toBe(false);
  });

  it("does not mutate the `now` it was handed", () => {
    const now = local(2026, 8, 7, 10, 12);
    parse("lunch tomorrow 1pm", now);
    expect(now.getTime()).toBe(local(2026, 8, 7, 10, 12).getTime());
  });
});

/* -------------------------------------------------------------------------- */

describe("times", () => {
  it("parses a bare meridiem hour", () => {
    expect(span(parse("standup 1pm"))).toEqual([
      local(2026, 8, 7, 13, 0),
      local(2026, 8, 7, 13, 30),
    ]);
  });

  it("parses minutes with a meridiem", () => {
    expect(parse("standup 1:30pm").start).toEqual(local(2026, 8, 7, 13, 30));
  });

  it("parses a spaced meridiem and dotted forms", () => {
    expect(parse("standup 1 pm").start).toEqual(local(2026, 8, 7, 13, 0));
    expect(parse("standup 1 p.m.").start).toEqual(local(2026, 8, 7, 13, 0));
  });

  it("parses 24-hour times", () => {
    expect(parse("sync 13:00").start).toEqual(local(2026, 8, 7, 13, 0));
    expect(parse("sync 23:45").start).toEqual(local(2026, 8, 7, 23, 45));
  });

  it("parses `at 3` using the afternoon heuristic", () => {
    expect(parse("call at 3").start).toEqual(local(2026, 8, 7, 15, 0));
  });

  it("reads a bare 8–11 as morning", () => {
    // 09:00 has already passed at 10:12, so it rolls to tomorrow — the hour is
    // what this test is about.
    for (const h of [8, 9, 10, 11]) expect(parse(`call at ${h}`).start!.getHours()).toBe(h);
    expect(parse("call at 12").start).toEqual(local(2026, 8, 7, 12, 0));
  });

  it("reads a bare 1–6 as afternoon, 7–11 as morning and 12 as noon", () => {
    for (const h of [1, 2, 3, 4, 5, 6]) expect(parse(`call at ${h}`).start!.getHours()).toBe(h + 12);
    for (const h of [7, 8, 9, 10, 11]) expect(parse(`call at ${h}`).start!.getHours()).toBe(h);
    expect(parse("lunch at 1").start).toEqual(local(2026, 8, 7, 13, 0));
    expect(parse("lunch at 12").start).toEqual(local(2026, 8, 7, 12, 0));
    const standup = parse("standup 7:30").start!;
    expect([standup.getHours(), standup.getMinutes()]).toEqual([7, 30]);
  });

  it.each([
    ["dinner at 7", 19, 0],
    ["dinner at 7:30", 19, 30],
    ["drinks at 8", 20, 0],
    ["movie tonight at 9", 21, 0],
    ["evening walk at 8", 20, 0],
    ["night shift at 10", 22, 0],
    ["dinner at 6", 18, 0],
    ["dinner at 11", 23, 0],
    ["dinner at 12", 12, 0],
    ["tonight 9", 21, 0],
    ["drinks 8", 20, 0],
  ])("reads 7–11 as evening when the phrase says so (%s)", (input, hour, minute) => {
    const start = parse(input).start!;
    expect([start.getHours(), start.getMinutes()]).toEqual([hour, minute]);
    expect(start.getDate()).toBe(7);
  });

  it.each([
    ["dinner at 7am", 7, 0],
    ["dinner at 11 am", 11, 0],
    ["dinner at 07:00", 7, 0],
    ["drinks at 19:30", 19, 30],
    ["drinks 9pm", 21, 0],
    ["night run at 05:30", 5, 30],
  ])("lets am/pm, a padded hour or a 24-hour time win over an evening word (%s)", (input, hour, minute) => {
    const start = parse(input).start!;
    expect([start.getHours(), start.getMinutes()]).toEqual([hour, minute]);
  });

  it.each([
    ["sync from 7 to 9", 7, 9],
    ["dinner from 7 to 9", 19, 21],
    ["drinks from 7 to 9", 19, 21],
    ["review from 1 to 3", 13, 15],
    ["workshop from 9 to 11", 9, 11],
    ["from 7 to 9", 7, 9],
    ["from 6 to 7", 18, 19],
    ["dinner 7-9", 19, 21],
    ["dinner 6-8", 18, 20],
    ["tonight 7-9", 19, 21],
    ["drinks 7 – 9 with Sam", 19, 21],
  ])("gives both ends of a bare range one reading (%s)", (input, from, to) => {
    const r = parse(input);
    expect([r.start!.getHours(), r.end!.getHours()]).toEqual([from, to]);
    expect(r.end!.getTime()).toBeGreaterThan(r.start!.getTime());
    expect(r.durationMin).toBe((to - from) * 60);
  });

  it("takes a bare hour straight after an evening word, when the phrase ends there", () => {
    const drinks = parse("drinks 8");
    expect(drinks.start).toEqual(local(2026, 8, 7, 20, 0));
    expect(drinks.title).toBe("drinks");
    expect(tokenSummary(drinks)).toEqual(["time:8@7-8"]);
    expect(parse("dinner 7 with Sam").start).toEqual(local(2026, 8, 7, 19, 0));
    expect(parse("dinner 7 tomorrow").start).toEqual(local(2026, 8, 8, 19, 0));
    for (const prose of ["drinks 8 people", "dinner for 8", "night 2 of the tour", "dinner 13"]) {
      const r = parse(prose);
      expect(r.tokens.some((t) => t.kind === "time"), prose).toBe(false);
      expect(r.title, prose).toBe(prose);
    }
  });

  it("takes a bare range only straight after an evening word, when the phrase ends there", () => {
    const dinner = parse("dinner 7-9");
    expect(span(dinner)).toEqual([local(2026, 8, 7, 19, 0), local(2026, 8, 7, 21, 0)]);
    expect(tokenSummary(dinner)).toEqual(["time:7-9@7-10"]);
    expect(dinner.title).toBe("dinner");
    for (const prose of ["dinner 2-4 people", "standup 7-9", "night 2-4 of the tour", "dinner 7.5"]) {
      const r = parse(prose);
      expect(r.tokens, prose).toEqual([]);
      expect(r.title, prose).toBe(prose);
    }
  });

  it("ends an evening range in the small hours, never the next afternoon", () => {
    expect(span(parse("dinner from 11 to 1"))).toEqual([local(2026, 8, 7, 23, 0), local(2026, 8, 8, 1, 0)]);
    expect(span(parse("drinks 10-12"))).toEqual([local(2026, 8, 7, 22, 0), local(2026, 8, 8, 0, 0)]);
    expect(span(parse("party 9pm to 2"))).toEqual([local(2026, 8, 7, 21, 0), local(2026, 8, 8, 2, 0)]);
    expect(ignoredSummary(parse("review 2pm to 1"))).toEqual(["time:to 1@11-15"]);
  });

  it("takes a zero-padded hour literally", () => {
    expect(parse("run at 07:30").start).toEqual(local(2026, 8, 8, 7, 30));
    expect(span(parse("06:00 – 07:00"))).toEqual([local(2026, 8, 8, 6, 0), local(2026, 8, 8, 7, 0)]);
    expect(span(parse("07:00 – 08:00"))).toEqual([local(2026, 8, 8, 7, 0), local(2026, 8, 8, 8, 0)]);
    expect(span(parse("22:00 – 01:00"))).toEqual([local(2026, 8, 7, 22, 0), local(2026, 8, 8, 1, 0)]);
  });

  it("requires `at` before a bare hour, so plain numbers stay in the title", () => {
    const r = parse("sprint 3 planning");
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("sprint 3 planning");
  });

  it("parses noon and midday as 12:00", () => {
    expect(parse("lunch noon").start).toEqual(local(2026, 8, 7, 12, 0));
    expect(parse("lunch midday").start).toEqual(local(2026, 8, 7, 12, 0));
  });

  it("parses midnight as the start of a day, never 12pm", () => {
    // Midnight today is behind us at 10:12, so it lands on tomorrow's 00:00.
    const r = parse("deploy midnight");
    expect(r.start).toEqual(local(2026, 8, 8, 0, 0));
  });

  it("treats 12pm as noon and 12am as midnight", () => {
    expect(parse("lunch 12pm").start!.getHours()).toBe(12);
    expect(parse("deploy 12am").start!.getHours()).toBe(0);
  });

  it("keeps the first time when several are written", () => {
    const r = parse("call 1pm 4pm");
    expect(r.start).toEqual(local(2026, 8, 7, 13, 0));
  });

  it("defaults a lone start to 30 minutes", () => {
    expect(parse("call 1pm").durationMin).toBe(30);
  });

  it("honours a custom default duration", () => {
    expect(parse("call 1pm", FRI, { defaultDurationMin: 45 }).durationMin).toBe(45);
    expect(parse("call 1pm", FRI, { defaultDurationMin: 45 }).end).toEqual(
      local(2026, 8, 7, 13, 45),
    );
  });
});

/* -------------------------------------------------------------------------- */

describe("a time with no day", () => {
  it("uses today when the time is still ahead", () => {
    expect(parse("call 1pm").start).toEqual(local(2026, 8, 7, 13, 0));
  });

  it("rolls to tomorrow when today's version has already gone", () => {
    expect(parse("call 9am").start).toEqual(local(2026, 8, 8, 9, 0));
  });

  it("does not roll when a day was named, even if it is in the past", () => {
    expect(parse("call today 9am").start).toEqual(local(2026, 8, 7, 9, 0));
  });
});

/* -------------------------------------------------------------------------- */

describe("ranges", () => {
  it("parses `1-2pm`, borrowing the meridiem leftwards", () => {
    expect(span(parse("review 1-2pm"))).toEqual([
      local(2026, 8, 7, 13, 0),
      local(2026, 8, 7, 14, 0),
    ]);
  });

  it("does not borrow a meridiem that would invert the range", () => {
    // "11-1pm" is 11am–1pm; reading the 11 as pm would end before it started.
    expect(span(parse("review 11-1pm"))).toEqual([
      local(2026, 8, 7, 11, 0),
      local(2026, 8, 7, 13, 0),
    ]);
  });

  it("parses both ends spelled out", () => {
    expect(span(parse("review 1pm-2:30pm"))).toEqual([
      local(2026, 8, 7, 13, 0),
      local(2026, 8, 7, 14, 30),
    ]);
  });

  it("parses en-dash and em-dash separators", () => {
    expect(parse("review 1–2pm").durationMin).toBe(60);
    expect(parse("review 1—2pm").durationMin).toBe(60);
  });

  it("parses `from 2 to 4` with the afternoon heuristic", () => {
    expect(span(parse("block from 2 to 4"))).toEqual([
      local(2026, 8, 7, 14, 0),
      local(2026, 8, 7, 16, 0),
    ]);
  });

  it("parses `9am to 10:30`, carrying the start's half of the day", () => {
    const r = parse("focus 9am to 10:30");
    expect(r.durationMin).toBe(90);
    expect(r.start!.getHours()).toBe(9);
    expect(r.end!.getHours()).toBe(10);
  });

  it("pushes the end forward a meridiem rather than inverting", () => {
    // "9am to 2" cannot mean 2am; it means 2pm.
    const r = parse("focus 9am to 2");
    expect(r.end!.getHours()).toBe(14);
  });

  it("accepts `until` and `till`", () => {
    expect(parse("block 1pm until 3pm").durationMin).toBe(120);
    expect(parse("block 1pm till 3pm").durationMin).toBe(120);
  });

  it("accepts named hours at either end", () => {
    expect(span(parse("lunch noon to 1pm"))).toEqual([
      local(2026, 8, 7, 12, 0),
      local(2026, 8, 7, 13, 0),
    ]);
  });

  it("refuses two bare numbers with no supporting signal", () => {
    const r = parse("sprint 2 to 4");
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("sprint 2 to 4");
  });

  it("carries the end onto the next day when the range crosses midnight", () => {
    expect(span(parse("drinks 10pm-1am"))).toEqual([
      local(2026, 8, 7, 22, 0),
      local(2026, 8, 8, 1, 0),
    ]);
    expect(parse("drinks 10pm-1am").durationMin).toBe(180);
  });

  it("crosses midnight against a named day too", () => {
    expect(span(parse("party tomorrow 9pm to midnight"))).toEqual([
      local(2026, 8, 8, 21, 0),
      local(2026, 8, 9, 0, 0),
    ]);
  });

  it("keeps the start but drops an implausible inverted end", () => {
    // 2pm–1pm is a typo, not a 23-hour booking.
    const r = parse("review 2pm-1pm");
    expect(span(r)).toEqual([local(2026, 8, 7, 14, 0), local(2026, 8, 7, 14, 30)]);
  });

  it("highlights only the start of a rejected range; the end is ignored, not title text", () => {
    const dashed = parse("call mom 2pm-1pm");
    expect(tokenSummary(dashed)).toEqual(["time:2pm@9-12"]);
    expect(ignoredSummary(dashed)).toEqual(["time:-1pm@12-16"]);
    expect(dashed.title).toBe("call mom");

    const worded = parse("from 2pm to 1pm review");
    expect(tokenSummary(worded)).toEqual(["time:from 2pm@0-8"]);
    expect(ignoredSummary(worded)).toEqual(["time:to 1pm@9-15"]);
    expect(worded.title).toBe("review");
    expect(span(worded)).toEqual([local(2026, 8, 7, 14, 0), local(2026, 8, 7, 14, 30)]);
  });

  it("reads a bare start in the morning when a fixed end would otherwise precede it", () => {
    expect(span(parse("shift from 7 to noon"))).toEqual([
      local(2026, 8, 8, 7, 0),
      local(2026, 8, 8, 12, 0),
    ]);
  });

  it("accepts an afternoon-to-morning overnight span", () => {
    // Neither an evening start nor an early-hours end — the length is what
    // makes it credible. 16 hours is a long shift, not a typo.
    expect(span(parse("night shift 5pm-9am"))).toEqual([
      local(2026, 8, 7, 17, 0),
      local(2026, 8, 8, 9, 0),
    ]);
    expect(span(parse("on call 6pm to 6am"))).toEqual([
      local(2026, 8, 7, 18, 0),
      local(2026, 8, 8, 6, 0),
    ]);
  });

  it("never returns a start after its end", () => {
    for (const input of ["2pm-1pm", "10pm-1am", "1-2pm", "from 2 to 4", "9am to 2", "noon to 1pm"]) {
      const r = parse(input);
      expect(r.end!.getTime()).toBeGreaterThan(r.start!.getTime());
    }
  });

  it("beats the single-time pass, so a range is never shredded", () => {
    expect(tokenSummary(parse("review 1-2pm"))).toEqual(["time:1-2pm@7-12"]);
  });
});

/* -------------------------------------------------------------------------- */

describe("durations", () => {
  it("parses `for 30min`", () => {
    expect(parse("coffee for 30min at 3pm").durationMin).toBe(30);
  });

  it("parses `for 1h`", () => {
    expect(parse("gym for 1h at 3pm").durationMin).toBe(60);
  });

  it("parses `for an hour` and `for a minute`", () => {
    expect(parse("walk for an hour at 2pm").durationMin).toBe(60);
    expect(parse("ping for a min at 2pm").durationMin).toBe(1);
  });

  it("parses `for half an hour`", () => {
    expect(parse("chat for half an hour at 2pm").durationMin).toBe(30);
  });

  it("parses `for 90 minutes`", () => {
    expect(span(parse("deep work for 90 minutes at 2pm"))).toEqual([
      local(2026, 8, 7, 14, 0),
      local(2026, 8, 7, 15, 30),
    ]);
  });

  it("parses fractional hours", () => {
    expect(parse("call for 1.5h at 2pm").durationMin).toBe(90);
  });

  it("applies a duration to an implied part-of-day time", () => {
    expect(span(parse("gym tomorrow morning for 45 mins"))).toEqual([
      local(2026, 8, 8, 9, 0),
      local(2026, 8, 8, 9, 45),
    ]);
  });

  it("lets an explicit range win over a duration", () => {
    expect(parse("review 1-2pm for 30min").durationMin).toBe(60);
  });

  it("does not apply a length beside a range: it is ignored, and leaves the title", () => {
    const r = parse("Design sync tomorrow 3-4pm for 90 minutes");
    expect(span(r)).toEqual([local(2026, 8, 8, 15, 0), local(2026, 8, 8, 16, 0)]);
    expect(r.durationMin).toBe(60);
    expect(r.title).toBe("Design sync");
    expect(tokenSummary(r)).toEqual(["date:tomorrow@12-20", "time:3-4pm@21-26"]);
    expect(ignoredSummary(r)).toEqual(["duration:for 90 minutes@27-41"]);
  });

  it.each([
    ["90 min sync 3-4pm", 15, 60, "sync"],
    ["for 30min 1-2pm review", 13, 60, "review"],
    ["1 hour sync 2-4pm", 14, 120, "sync"],
    ["drinks 10pm-1am for 2 hours", 22, 180, "drinks"],
    ["sync 3-4pm for 1 hour", 15, 60, "sync"],
  ])("keeps the range's own length wherever a length sits beside it (%s)", (input, hour, minutes, title) => {
    const r = parse(input);
    expect(r.start!.getHours()).toBe(hour);
    expect(r.durationMin).toBe(minutes);
    expect(r.tokens.map((t) => t.kind)).toEqual(["time"]);
    expect(r.ignored.map((t) => t.kind)).toEqual(["duration"]);
    expect(r.title).toBe(title);
  });

  it("still lets a length set the end when there is only a start time", () => {
    const r = parse("sync 3pm for 90 minutes");
    expect(span(r)).toEqual([local(2026, 8, 7, 15, 0), local(2026, 8, 7, 16, 30)]);
    expect(r.title).toBe("sync");
    expect(tokenSummary(r)).toEqual(["time:3pm@5-8", "duration:for 90 minutes@9-23"]);
  });

  it("falls back to the length when the range is a typo and is dropped", () => {
    const r = parse("sync 2pm-1pm for 30min");
    expect(r.durationMin).toBe(30);
    expect(r.tokens.some((t) => t.kind === "duration")).toBe(true);
  });

  it("applies to the default slot when no time is given", () => {
    expect(span(parse("focus for 2 hours"))).toEqual([
      local(2026, 8, 7, 10, 30),
      local(2026, 8, 7, 12, 30),
    ]);
  });

  it("keeps a duration off all-day, so a dated `for 1h` stays timed", () => {
    const r = parse("call tomorrow for 1h");
    expect(r.allDay).toBe(false);
    expect(r.durationMin).toBe(60);
  });

  it("starts a dated length on that day: 09:00, or the default slot when the day is today", () => {
    expect(span(parse("call tomorrow for 1h"))).toEqual([
      local(2026, 8, 8, 9, 0),
      local(2026, 8, 8, 10, 0),
    ]);
    expect(span(parse("workshop tomorrow for 2 hours"))).toEqual([
      local(2026, 8, 8, 9, 0),
      local(2026, 8, 8, 11, 0),
    ]);
    expect(span(parse("offsite friday 90 minutes", MON))).toEqual([
      local(2026, 8, 7, 9, 0),
      local(2026, 8, 7, 10, 30),
    ]);
    expect(span(parse("review 5m docs tomorrow"))).toEqual([
      local(2026, 8, 8, 9, 0),
      local(2026, 8, 8, 9, 5),
    ]);
    expect(span(parse("offsite friday 90 minutes", FRI))).toEqual([
      local(2026, 8, 7, 10, 30),
      local(2026, 8, 7, 12, 0),
    ]);
    expect(span(parse("workshop today for 2 hours"))).toEqual([
      local(2026, 8, 7, 10, 30),
      local(2026, 8, 7, 12, 30),
    ]);
  });

  it("stays on today when the default slot would spill past midnight", () => {
    const late = local(2026, 8, 7, 23, 45);
    expect(parse("focus today for 1h", late).start).toEqual(local(2026, 8, 7, 23, 30));
  });

  it("applies the first length and ignores any other", () => {
    const r = parse("gym for 1h for 2h");
    expect(r.durationMin).toBe(60);
    expect(kinds(r.tokens)).toBe("duration:for 1h");
    expect(kinds(r.ignored)).toBe("duration:for 2h");
    expect(r.title).toBe("gym");
  });

  it("reads a bare duration adjectivally — nobody types `for`", () => {
    const r = parse("30 min standup");
    expect(r.durationMin).toBe(30);
    expect(r.tokens).toEqual([
      { text: "30 min", start: 0, end: 6, kind: "duration" },
    ]);
    expect(r.title).toBe("standup");
  });

  it.each([
    ["1 hour meeting", 60],
    ["90 minutes", 90],
    ["2 hrs offsite", 120],
    ["1.5 hours planning", 90],
    ["45 minute sync", 45],
    ["an hour with sam", 60],
    ["half an hour retro", 30],
  ])("parses %s as %i minutes", (input, minutes) => {
    expect(parse(input).durationMin).toBe(minutes);
  });

  it.each(["90m standup", "1h review", "45min sync"])(
    "takes short units when attached to the number (%s)",
    (input) => {
      expect(parse(input).durationMin).toBeGreaterThan(0);
      expect(parse(input).tokens.some((t) => t.kind === "duration")).toBe(true);
    },
  );

  it("leaves a spaced short unit alone — `3 m` is title text", () => {
    // only the attached form (`3m`) is unambiguously a duration
    const r = parse("plan 3 m");
    expect(r.tokens.some((t) => t.kind === "duration")).toBe(false);
  });

  it("does not mistake a version or quarter for a duration", () => {
    // no word boundary before the digit, so `Q1 hours` can't match
    expect(parse("Q1 hours review").tokens.some((t) => t.kind === "duration"))
      .toBe(false);
    expect(parse("v2 hours").tokens.some((t) => t.kind === "duration"))
      .toBe(false);
  });

  it("rejects an implausible duration rather than booking it", () => {
    expect(parse("48 hours").durationMin).not.toBe(48 * 60);
  });

  it("lets an explicit `for` win over a bare number elsewhere", () => {
    const r = parse("2 hour drive for 30 minutes");
    expect(r.durationMin).toBe(30);
  });

  it("combines a bare duration with a start time", () => {
    const r = parse("1 hour sync at 2pm");
    expect(r.durationMin).toBe(60);
    expect(r.start!.getHours()).toBe(14);
    expect(r.end!.getHours()).toBe(15);
  });
});

/* -------------------------------------------------------------------------- */

describe("offsets from now", () => {
  it.each([
    ["sync in 10 minutes", local(2026, 8, 7, 10, 22)],
    ["lunch in an hour", local(2026, 8, 7, 11, 12)],
    ["call in half an hour", local(2026, 8, 7, 10, 42)],
    ["call in 2 hours", local(2026, 8, 7, 12, 12)],
    ["lunch in 1.5 hours", local(2026, 8, 7, 11, 42)],
    ["In 90 min standup", local(2026, 8, 7, 11, 42)],
    ["deploy in 30 hours", local(2026, 8, 8, 16, 12)],
  ])("starts %s that far from now, at the default length", (input, start) => {
    const r = parse(input);
    expect(r.start).toEqual(start);
    expect(r.durationMin).toBe(30);
    expect(r.tokens.map((t) => t.kind)).toEqual(["time"]);
    expect(r.confidence).toBe("full");
  });

  it("highlights the whole phrase as a time and strips it from the title", () => {
    const r = parse("sync in 10 minutes");
    expect(tokenSummary(r)).toEqual(["time:in 10 minutes@5-18"]);
    expect(r.title).toBe("sync");
  });

  it("crosses midnight with the clock", () => {
    expect(parse("call in 2 hours", local(2026, 8, 7, 23, 10)).start).toEqual(local(2026, 8, 8, 1, 10));
  });

  it("drops the seconds of `now`", () => {
    const now = new Date(2026, 7, 7, 10, 12, 40, 500);
    expect(parse("sync in 10 minutes", now).start).toEqual(local(2026, 8, 7, 10, 22));
  });

  it("keeps `for` as the length beside an offset", () => {
    const r = parse("sync in 10 minutes for 1 hour");
    expect(span(r)).toEqual([local(2026, 8, 7, 10, 22), local(2026, 8, 7, 11, 22)]);
    expect(kinds(r.tokens)).toBe("time:in 10 minutes | duration:for 1 hour");
  });

  it("takes the day from a named day and the clock from the offset", () => {
    expect(parse("call tomorrow in 2 hours").start).toEqual(local(2026, 8, 8, 12, 12));
  });

  it("leaves an offset too far out to be a start time in the title", () => {
    const r = parse("call in 200 hours");
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("call in 200 hours");
  });

  it("does not read `in am` or `in a meeting` as an offset", () => {
    expect(parse("dentist in am").tokens).toEqual([]);
    expect(parse("stuck in a meeting").tokens).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */

describe("relative days", () => {
  it("parses today", () => {
    expect(parse("standup today 2pm").start).toEqual(local(2026, 8, 7, 14, 0));
  });

  it("parses tomorrow", () => {
    expect(parse("standup tomorrow 2pm").start).toEqual(local(2026, 8, 8, 14, 0));
  });

  it("parses common tomorrow shorthands", () => {
    for (const w of ["tmrw", "tmw", "tmr"]) {
      expect(parse(`standup ${w} 2pm`).start).toEqual(local(2026, 8, 8, 14, 0));
    }
  });

  it("parses yesterday, without pretending it is in the future", () => {
    expect(parse("notes yesterday 2pm").start).toEqual(local(2026, 8, 6, 14, 0));
  });

  it("reads tonight as today at 7pm", () => {
    expect(parse("drinks tonight").start).toEqual(local(2026, 8, 7, 19, 0));
  });

  it("lets an explicit time override tonight's implied hour", () => {
    expect(parse("drinks tonight 9pm").start).toEqual(local(2026, 8, 7, 21, 0));
  });

  it("parses `this afternoon` / `this morning` / `this evening`", () => {
    expect(parse("nap this afternoon").start).toEqual(local(2026, 8, 7, 14, 0));
    expect(parse("run this morning").start).toEqual(local(2026, 8, 7, 9, 0));
    expect(parse("read this evening").start).toEqual(local(2026, 8, 7, 19, 0));
  });

  it("parses a part-of-day that trails a day we already understood", () => {
    expect(parse("review tomorrow morning").start).toEqual(local(2026, 8, 8, 9, 0));
    expect(parse("review monday afternoon", MON).start).toEqual(local(2026, 8, 3, 14, 0));
  });

  it("ignores a part of day that a clock time overrules, unless it also names the day", () => {
    const r = parse("standup tomorrow morning 9am");
    expect(r.start).toEqual(local(2026, 8, 8, 9, 0));
    expect(kinds(r.tokens)).toBe("date:tomorrow | time:9am");
    expect(kinds(r.ignored)).toBe("date:morning");
    expect(r.title).toBe("standup");

    const tonight = parse("drinks tonight 9pm");
    expect(kinds(tonight.tokens)).toBe("date:tonight | time:9pm");
    expect(tonight.ignored).toEqual([]);
  });

  it("applies the first day written and ignores a later one that disagrees", () => {
    const r = parse("lunch tomorrow friday", MON);
    expect(r.start).toEqual(local(2026, 8, 4, 0, 0));
    expect(kinds(r.tokens)).toBe("date:tomorrow");
    expect(kinds(r.ignored)).toBe("date:friday");
    expect(r.title).toBe("lunch");

    const agree = parse("lunch tomorrow saturday");
    expect(kinds(agree.tokens)).toBe("date:tomorrow | date:saturday");
    expect(agree.ignored).toEqual([]);
  });

  it("leaves a bare part-of-day word in the title", () => {
    const r = parse("morning pages");
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("morning pages");
  });

  it("parses `next week` as seven days on", () => {
    expect(parse("retro next week").start).toEqual(local(2026, 8, 14, 0, 0));
  });

  it("parses `this weekend` as the coming Saturday", () => {
    expect(parse("trip this weekend").start).toEqual(local(2026, 8, 8, 0, 0));
  });
});

/* -------------------------------------------------------------------------- */

describe("weekdays — the two rules everyone gets wrong", () => {
  it("resolves a bare weekday forwards", () => {
    // Monday 3 Aug → Friday 7 Aug.
    expect(parse("demo friday", MON).start).toEqual(local(2026, 8, 7, 0, 0));
  });

  it("RULE 1: a bare weekday means TODAY when today is that weekday", () => {
    expect(parse("demo friday", FRI).start).toEqual(local(2026, 8, 7, 0, 0));
    expect(parse("demo friday 3pm", FRI).start).toEqual(local(2026, 8, 7, 15, 0));
  });

  it("RULE 1 does not consult the clock — a past hour today stays today", () => {
    // Typed at 10:12 on Friday, "friday 9am" is this morning, not next week.
    expect(parse("demo friday 9am", FRI).start).toEqual(local(2026, 8, 7, 9, 0));
  });

  it("`this friday` matches the bare reading exactly", () => {
    expect(parse("demo this friday", FRI).start).toEqual(parse("demo friday", FRI).start);
    expect(parse("demo this friday", MON).start).toEqual(parse("demo friday", MON).start);
  });

  it("RULE 2: `next friday` is always exactly a week past the bare reading", () => {
    expect(parse("demo next friday", MON).start).toEqual(local(2026, 8, 14, 0, 0));
    expect(parse("demo next friday", FRI).start).toEqual(local(2026, 8, 14, 0, 0));
  });

  it("RULE 2 means bare and `next` can never collide, on any day of the week", () => {
    for (let offset = 0; offset < 7; offset++) {
      const now = local(2026, 8, 3 + offset, 12, 0);
      for (const day of ["monday", "wednesday", "friday", "sunday"]) {
        const bare = parse(day, now).start!;
        const next = parse(`next ${day}`, now).start!;
        expect(next.getTime()).toBeGreaterThan(bare.getTime());
        expect(Math.round((next.getTime() - bare.getTime()) / 86400000)).toBe(7);
      }
    }
  });

  it("`last friday` is the most recent past Friday", () => {
    expect(parse("notes last friday", MON).start).toEqual(local(2026, 7, 31, 0, 0));
    expect(parse("notes last friday", FRI).start).toEqual(local(2026, 7, 31, 0, 0));
  });

  it("accepts abbreviations", () => {
    expect(parse("1:1 mon 2pm", FRI).start).toEqual(local(2026, 8, 10, 14, 0));
    expect(parse("1:1 tue", FRI).start).toEqual(local(2026, 8, 11, 0, 0));
    expect(parse("1:1 weds", FRI).start).toEqual(local(2026, 8, 12, 0, 0));
    expect(parse("1:1 thurs", FRI).start).toEqual(local(2026, 8, 13, 0, 0));
    expect(parse("1:1 sat", FRI).start).toEqual(local(2026, 8, 8, 0, 0));
    expect(parse("1:1 sun", FRI).start).toEqual(local(2026, 8, 9, 0, 0));
  });

  it("accepts `on monday` and `coming monday`", () => {
    expect(parse("demo on monday", FRI).start).toEqual(local(2026, 8, 10, 0, 0));
    expect(parse("demo coming monday", FRI).start).toEqual(local(2026, 8, 10, 0, 0));
  });

  it("resolves every weekday name to the right day of the week", () => {
    const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    names.forEach((name, index) => {
      expect(parse(name, MON).start!.getDay()).toBe(index);
    });
  });
});

/* -------------------------------------------------------------------------- */

describe("explicit dates", () => {
  it("parses `on 12 Aug`", () => {
    expect(parse("trip on 12 Aug").start).toEqual(local(2026, 8, 12, 0, 0));
  });

  it("parses `Aug 12`", () => {
    expect(parse("trip Aug 12").start).toEqual(local(2026, 8, 12, 0, 0));
  });

  it("parses ordinals and full month names", () => {
    expect(parse("trip August 12th").start).toEqual(local(2026, 8, 12, 0, 0));
    expect(parse("trip 12th August").start).toEqual(local(2026, 8, 12, 0, 0));
  });

  it("parses an explicit year", () => {
    expect(parse("trip 12 Aug 2028").start).toEqual(local(2028, 8, 12, 0, 0));
  });

  it("rolls a bare date that has already passed into next year", () => {
    // 3 Jan is behind 7 Aug 2026, so it means 2027.
    expect(parse("trip Jan 3").start).toEqual(local(2027, 1, 3, 0, 0));
  });

  it("keeps today's date in the current year", () => {
    expect(parse("trip Aug 7").start).toEqual(local(2026, 8, 7, 0, 0));
  });

  it("reads a numeric date month-first by default", () => {
    expect(parse("trip 12/08").start).toEqual(local(2026, 12, 8, 0, 0));
  });

  it("reads a numeric date day-first when asked", () => {
    expect(parse("trip 12/08", FRI, { dateOrder: "day-first" }).start).toEqual(
      local(2026, 8, 12, 0, 0),
    );
  });

  it("lets an unambiguous half settle the order regardless of the option", () => {
    expect(parse("trip 25/12").start).toEqual(local(2026, 12, 25, 0, 0));
    expect(parse("trip 12/25", FRI, { dateOrder: "day-first" }).start).toEqual(
      local(2026, 12, 25, 0, 0),
    );
  });

  it("parses a four-digit year on a numeric date", () => {
    expect(parse("release 3/14/2027").start).toEqual(local(2027, 3, 14, 0, 0));
  });

  it("reads a two-digit year as this century", () => {
    expect(parse("release 3/14/27").start).toEqual(local(2027, 3, 14, 0, 0));
  });

  it("beats the time pass, so `12/08` is never mined for a clock", () => {
    expect(tokenSummary(parse("trip 12/08"))).toEqual(["date:12/08@5-10"]);
  });

  it("combines a date with a time", () => {
    expect(parse("dentist Aug 20 at 3pm").start).toEqual(local(2026, 8, 20, 15, 0));
  });
});

/* -------------------------------------------------------------------------- */

describe("all-day", () => {
  it("treats a date with no time as all-day", () => {
    const r = parse("offsite tomorrow");
    expect(r.allDay).toBe(true);
    expect(span(r)).toEqual([local(2026, 8, 8, 0, 0), local(2026, 8, 8, 0, 0)]);
    expect(r.durationMin).toBeNull();
  });

  it("parses an explicit `all day`", () => {
    const r = parse("offsite all day tomorrow");
    expect(r.allDay).toBe(true);
    expect(r.start).toEqual(local(2026, 8, 8, 0, 0));
    expect(r.title).toBe("offsite");
  });

  it("accepts the hyphenated and closed-up spellings", () => {
    expect(parse("offsite all-day tomorrow").allDay).toBe(true);
    expect(parse("offsite allday tomorrow").allDay).toBe(true);
  });

  it("defaults `all day` with no date to today", () => {
    expect(parse("offsite all day").start).toEqual(local(2026, 8, 7, 0, 0));
  });

  it("wins over a time, when someone writes both", () => {
    expect(parse("offsite all day tomorrow 2pm").allDay).toBe(true);
  });

  it("ignores a time, a length or a part of day it overrules", () => {
    const timed = parse("offsite all day tomorrow 2pm");
    expect(kinds(timed.tokens)).toBe("date:all day | date:tomorrow");
    expect(kinds(timed.ignored)).toBe("time:2pm");

    const ranged = parse("offsite all day tomorrow 2-4pm for 1h");
    expect(kinds(ranged.tokens)).toBe("date:all day | date:tomorrow");
    expect(kinds(ranged.ignored)).toBe("time:2-4pm | duration:for 1h");

    const long = parse("offsite all day for 2 hours");
    expect(long).toMatchObject({ allDay: true, durationMin: null, title: "offsite" });
    expect(kinds(long.ignored)).toBe("duration:for 2 hours");

    const morning = parse("offsite all day tomorrow morning");
    expect(kinds(morning.tokens)).toBe("date:all day | date:tomorrow");
    expect(kinds(morning.ignored)).toBe("date:morning");
  });

  it("is not triggered by a time alone", () => {
    expect(parse("call 2pm").allDay).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */

describe("attendees", () => {
  it("finds a bare email", () => {
    expect(parse("coffee sam@example.com").attendees).toEqual(["sam@example.com"]);
  });

  it("swallows a leading `with`", () => {
    const r = parse("lunch with sam@example.com");
    expect(r.attendees).toEqual(["sam@example.com"]);
    expect(r.title).toBe("lunch");
    expect(tokenSummary(r)).toEqual(["attendee:with sam@example.com@6-26"]);
  });

  it("swallows a leading `w/`", () => {
    expect(parse("sync w/ sam@a.io").title).toBe("sync");
  });

  it("collects several addresses in order", () => {
    expect(parse("sync sam@a.io jo@b.io").attendees).toEqual(["sam@a.io", "jo@b.io"]);
  });

  it("dedupes case-insensitively but keeps the text as written", () => {
    expect(parse("sync Sam@A.io sam@a.io").attendees).toEqual(["Sam@A.io"]);
  });

  it("protects an address that contains something time-like", () => {
    const r = parse("ping noon@example.com");
    expect(r.attendees).toEqual(["noon@example.com"]);
    expect(r.tokens.every((t) => t.kind === "attendee")).toBe(true);
    expect(r.start).toEqual(local(2026, 8, 7, 10, 30)); // the default slot, not noon
  });

  it("protects a plus-addressed email that contains a clock time", () => {
    const r = parse("call sam+3pm@acme.com tomorrow");
    expect(r.attendees).toEqual(["sam+3pm@acme.com"]);
    expect(r.allDay).toBe(true);
    expect(r.start).toEqual(local(2026, 8, 8, 0, 0));
  });

  it("does not treat a location `@` as an address", () => {
    expect(parse("dinner @ Padella").attendees).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */

describe("location — and how `at` is disambiguated", () => {
  it("parses `at Padella`", () => {
    const r = parse("lunch at Padella");
    expect(r.location).toBe("Padella");
    expect(r.title).toBe("lunch");
  });

  it("parses `@ Padella` and `@Padella`", () => {
    expect(parse("dinner @ Padella").location).toBe("Padella");
    expect(parse("dinner @Padella").location).toBe("Padella");
  });

  it("never steals `at 3` — the time pass claims it first", () => {
    const r = parse("call at 3");
    expect(r.location).toBeNull();
    expect(r.start).toEqual(local(2026, 8, 7, 15, 0));
  });

  it("never steals `at 3pm`, `at noon`, or `at 9:30`", () => {
    expect(parse("call at 3pm").location).toBeNull();
    expect(parse("call at noon").location).toBeNull();
    expect(parse("call at 9:30").location).toBeNull();
  });

  it("handles both senses of `at` in one line", () => {
    const r = parse("lunch at Padella at 1pm");
    expect(r.location).toBe("Padella");
    expect(r.start).toEqual(local(2026, 8, 7, 13, 0));
    expect(r.title).toBe("lunch");
  });

  it("stops at the next phrase it already understood", () => {
    const r = parse("lunch at Padella tomorrow 1pm");
    expect(r.location).toBe("Padella");
    expect(span(r)).toEqual([local(2026, 8, 8, 13, 0), local(2026, 8, 8, 13, 30)]);
  });

  it("stops at a comma", () => {
    expect(parse("lunch at Padella, bring notes").location).toBe("Padella");
  });

  it("keeps a multi-word venue", () => {
    expect(parse("coffee with sam@x.io at Blue Bottle").location).toBe("Blue Bottle");
  });

  it("refuses a candidate that starts with a digit", () => {
    expect(parse("standup at 10 tomorrow").location).toBeNull();
  });

  it("takes only the first location", () => {
    expect(parse("lunch at Padella at Brat").location).toBe("Padella");
  });
});

/* -------------------------------------------------------------------------- */

describe("location — `in <place>`", () => {
  it("reads the place in the reported sentence and ignores the unapplied length", () => {
    const r = parse("Design sync tomorrow 3-4pm in the Blue Room for 90 minutes");
    expect(r).toMatchObject({
      title: "Design sync",
      location: "the Blue Room",
      durationMin: 60,
    });
    expect(span(r)).toEqual([local(2026, 8, 8, 15, 0), local(2026, 8, 8, 16, 0)]);
    expect(tokenSummary(r)).toEqual([
      "date:tomorrow@12-20",
      "time:3-4pm@21-26",
      "location:in the Blue Room@27-43",
    ]);
    expect(ignoredSummary(r)).toEqual(["duration:for 90 minutes@44-58"]);
  });

  it.each([
    ["sync 3-4pm in the Blue Room", "the Blue Room", "sync"],
    ["meet in the Blue Room.", "the Blue Room", "meet"],
    ["meet in the Blue Room, bring laptop", "the Blue Room", "meet, bring laptop"],
    ["in the Blue Room 3pm design sync", "the Blue Room", "design sync"],
    ["retro in the conference room", "the conference room", "retro"],
    ["retro in the main conference room for 1h", "the main conference room", "retro"],
    ["sync in my office 2pm", "my office", "sync"],
    ["demo in our lab tomorrow", "our lab", "demo"],
    ["standup in Room 4 at 9am", "Room 4", "standup"],
    ["standup in room 4b", "room 4b", "standup"],
    ["standup in rm 12", "rm 12", "standup"],
    ["demo in room B tomorrow", "room B", "demo"],
    ["kickoff in Berlin office for 2 hours", "Berlin office", "kickoff"],
    ["all hands in Turing Hall", "Turing Hall", "all hands"],
  ])("takes a place from %s", (input, location, title) => {
    expect(parse(input)).toMatchObject({ location, title });
  });

  it.each([
    "training in Python",
    "sync in 10 minutes",
    "lunch in an hour",
    "review in progress",
    "lunch in London",
    "meet in NYC",
    "coffee in Café Nero 3pm",
    "call in St. Pancras tomorrow",
    "yoga in the park with Sam",
    "call in 2 hours",
    "call in the morning",
    "call tomorrow in the afternoon",
    "workshop in the Evening",
    "trip in March",
    "launch in two weeks",
    "planning in Q3",
    "meet in person",
    "PR in Review",
    "drop in",
    "check in tomorrow",
    "more room for improvement in room for growth",
  ])("does not read a place into %s", (input) => {
    const r = parse(input);
    expect(r.location).toBeNull();
    expect(r.tokens.some((t) => t.kind === "location")).toBe(false);
  });

  it("needs the place to end the phrase, so prose after it stays in the title", () => {
    for (const input of [
      "deep dive in React hooks",
      "fix leak in the kitchen ceiling",
      "review in the lab results",
      "notes in the office move plan",
    ]) {
      expect(parse(input), input).toMatchObject({ location: null, title: input });
    }
  });

  it("needs a lowercase `in`", () => {
    expect(parse("Meet In the Blue Room")).toMatchObject({
      location: null,
      title: "Meet In the Blue Room",
    });
  });

  it("reads `in 2 hours` as an offset from now, never a place", () => {
    const r = parse("call in 2 hours");
    expect(tokenSummary(r)).toEqual(["time:in 2 hours@5-15"]);
    expect(r.location).toBeNull();
  });

  it("takes a place and an offset from the same line", () => {
    expect(parse("meet in the Blue Room in 10 minutes")).toMatchObject({
      title: "meet",
      location: "the Blue Room",
      start: local(2026, 8, 7, 10, 22),
    });
  });

  it("gives way to `at`, whose reach is unchanged", () => {
    expect(parse("lunch in the Blue Room at Padella")).toMatchObject({
      location: "Padella",
      title: "lunch in the Blue Room",
    });
    expect(parse("lunch at Padella in Soho tomorrow").location).toBe("Padella in Soho");
    expect(parse("dinner @Padella 7pm").location).toBe("Padella");
  });
});

/* -------------------------------------------------------------------------- */

describe("token offsets", () => {
  it("reports exact spans for a full sentence", () => {
    const input = "lunch with sam@example.com tomorrow 1pm";
    const r = parse(input);
    expect(tokenSummary(r)).toEqual([
      "attendee:with sam@example.com@6-26",
      "date:tomorrow@27-35",
      "time:1pm@36-39",
    ]);
  });

  it("token text always equals the slice it points at", () => {
    const inputs = [
      "lunch with sam@example.com tomorrow 1pm",
      "  standup   next friday  from 2 to 4  ",
      "gym for 1h tomorrow morning at Third Space",
      "offsite all day on 12 Aug",
      "drinks 10pm-1am @ The Bar",
      "review 1:30pm-2:30pm",
    ];
    for (const input of inputs) {
      const r = parse(input);
      expect(r.tokens.length).toBeGreaterThan(0);
      for (const t of r.tokens) {
        expect(input.slice(t.start, t.end)).toBe(t.text);
      }
    }
  });

  it("returns tokens sorted by offset, never overlapping, never whitespace-padded", () => {
    const input = "gym for 1h tomorrow morning at Third Space with sam@a.io";
    const r = parse(input);
    let prevEnd = -1;
    for (const t of r.tokens) {
      expect(t.start).toBeGreaterThanOrEqual(prevEnd);
      expect(t.end).toBeGreaterThan(t.start);
      expect(t.text).toBe(t.text.trim());
      prevEnd = t.end;
    }
  });

  it("keeps offsets right when the phrase is at the very start or end", () => {
    expect(parse("1pm standup").tokens[0]).toEqual<QuickAddToken>({
      text: "1pm",
      start: 0,
      end: 3,
      kind: "time",
    });
    const trailing = parse("standup 1pm");
    expect(trailing.tokens[0].end).toBe(11);
  });

  it("keeps offsets right with leading whitespace and unicode in the title", () => {
    const input = "  café ☕ tomorrow 1pm";
    const r = parse(input);
    for (const t of r.tokens) expect(input.slice(t.start, t.end)).toBe(t.text);
    expect(r.title).toBe("café ☕");
  });

  it("labels every token with the right kind", () => {
    const r = parse("gym for 1h tomorrow at Third Space with sam@a.io");
    expect(r.tokens.map((t) => t.kind).sort()).toEqual([
      "attendee",
      "date",
      "duration",
      "location",
    ]);
  });
});

/* -------------------------------------------------------------------------- */

describe("title stripping", () => {
  it("removes every consumed phrase", () => {
    expect(parse("lunch with sam@example.com tomorrow 1pm").title).toBe("lunch");
  });

  it("collapses whitespace left behind", () => {
    expect(parse("  padded   title   tomorrow  ").title).toBe("padded title");
  });

  it("drops an orphaned trailing connector", () => {
    expect(parse("sync with sam@a.io and jo@b.io tomorrow 2pm").title).toBe("sync");
  });

  it("drops orphaned commas", () => {
    expect(parse("standup, tomorrow, 9am").title).toBe("standup");
  });

  it("preserves the casing and inner punctuation of the title", () => {
    expect(parse("Q3 Planning: phase-two tomorrow 2pm").title).toBe("Q3 Planning: phase-two");
  });

  it("can be empty when the whole input was understood", () => {
    expect(parse("tomorrow 1pm").title).toBe("");
  });

  it("keeps words that only look temporal", () => {
    expect(parse("march the length of the field").title).toBe("march the length of the field");
  });
});

/* -------------------------------------------------------------------------- */

describe("regressions from the ⌘K fuzz", () => {
  it("keeps `with <Name>` in the title next to a location", () => {
    expect(parse("@Padella with Sam")).toMatchObject({ title: "with Sam", location: "Padella" });
    expect(parse("with Sam @Padella")).toMatchObject({ title: "with Sam", location: "Padella" });
    expect(parse("at Padella with Sam")).toMatchObject({ title: "with Sam", location: "Padella" });
    expect(parse("@Padella with Sam and Jo")).toMatchObject({ title: "with Sam and Jo" });
    expect(parse("@Borough Market with Sam tomorrow 1pm")).toMatchObject({
      title: "with Sam",
      location: "Borough Market",
    });
    expect(parse("with Sam tomorrow 1pm").title).toBe("with Sam");
    expect(parse("w/ Sam tomorrow").title).toBe("w/ Sam");
    expect(parse("with sam@x.com at Padella with Jo")).toMatchObject({
      title: "with Jo",
      attendees: ["sam@x.com"],
      location: "Padella",
    });
  });

  it("only strips connectors as whole words", () => {
    for (const [input, title] of [
      ["meet with Pat tomorrow", "meet with Pat"],
      ["Onboarding call with Pat @Padella", "Onboarding call with Pat"],
      ["Onboarding tomorrow", "Onboarding"],
      ["Format tomorrow", "Format"],
      ["Tokyo trip tomorrow", "Tokyo trip"],
      ["Interview tomorrow 2pm", "Interview"],
      ["Chat tomorrow", "Chat"],
      ["call Anton tomorrow", "call Anton"],
      ["Withdraw cash tomorrow", "Withdraw cash"],
      ["Fromage tasting tomorrow", "Fromage tasting"],
      ["lunch at Padella at Brat", "lunch at Brat"],
      ["lunch on tomorrow", "lunch"],
      ["lunch tomorrow at", "lunch"],
    ] as const) {
      expect(parse(input).title, input).toBe(title);
    }
  });

  it("does not read `at` glued to a word as a place, but does take a glued `@`", () => {
    expect(parse("Atlas review tomorrow")).toMatchObject({ title: "Atlas review", location: null });
    expect(parse("Attend standup tomorrow")).toMatchObject({ title: "Attend standup", location: null });
    expect(parse("lunch atPadella").location).toBeNull();
    expect(parse("dinner@Padella with Sam")).toMatchObject({ title: "dinner with Sam", location: "Padella" });
  });

  it("ends a place at w/, for, on and from", () => {
    expect(parse("lunch @Padella w/ Sam")).toMatchObject({ title: "lunch w/ Sam", location: "Padella" });
    expect(parse("lunch at Padella for lunch")).toMatchObject({ title: "lunch for lunch", location: "Padella" });
  });

  it("keeps street numbers and day-named venues as places", () => {
    expect(parse("meet at 10 Downing Street")).toMatchObject({ title: "meet", location: "10 Downing Street" });
    expect(parse("meet at 1 Poultry")).toMatchObject({ title: "meet", location: "1 Poultry" });
    expect(parse("dinner at Sat Bains")).toMatchObject({ title: "dinner", location: "Sat Bains", allDay: false });
    expect(parse("record at Sun Studios")).toMatchObject({ title: "record", location: "Sun Studios" });
    expect(parse("meet at 3 tomorrow")).toMatchObject({ title: "meet", location: null });
    expect(parse("meet at 3 tomorrow").start).toEqual(local(2026, 8, 8, 15, 0));
    expect(parse("lunch at Bar 42 tomorrow")).toMatchObject({ title: "lunch", location: "Bar 42" });
  });

  it("tidies the punctuation left behind by consumed phrases", () => {
    expect(parse("Lunch, tomorrow, 1pm, at Padella, with Sam").title).toBe("Lunch, with Sam");
    expect(parse("dinner @Padella, with Sam").title).toBe("dinner, with Sam");
    expect(parse("lunch at Padella, bring notes").title).toBe("lunch, bring notes");
    expect(parse("lunch with Sam (sam@x.com)")).toMatchObject({ title: "lunch with Sam", attendees: ["sam@x.com"] });
    expect(parse("lunch <sam@x.com>").title).toBe("lunch");
    expect(parse("lunch (tomorrow 1pm)").title).toBe("lunch");
  });
});

describe("confidence", () => {
  it("is `none` when nothing was recognised", () => {
    expect(parse("book flight").confidence).toBe("none");
    expect(parse("").confidence).toBe("none");
  });

  it("is `partial` for a time with no day", () => {
    expect(parse("call 1pm").confidence).toBe("partial");
  });

  it("is `partial` for attendees or a location alone", () => {
    expect(parse("lunch with sam@a.io").confidence).toBe("partial");
    expect(parse("lunch at Padella").confidence).toBe("partial");
    expect(parse("focus for 2 hours").confidence).toBe("partial");
  });

  it("is `full` for a day plus a time", () => {
    expect(parse("standup tomorrow 9am").confidence).toBe("full");
    expect(parse("demo next friday at 3").confidence).toBe("full");
  });

  it("is `full` for an all-day date, which is equally well understood", () => {
    expect(parse("offsite tomorrow").confidence).toBe("full");
    expect(parse("offsite all day").confidence).toBe("full");
  });

  it("is `full` when a part-of-day supplies the hour", () => {
    expect(parse("drinks tonight").confidence).toBe("full");
    expect(parse("nap this afternoon").confidence).toBe("full");
  });
});

/* -------------------------------------------------------------------------- */

describe("DST boundaries", () => {
  // Local hours inside a transition window are not portable, so these assert
  // calendar dates and elapsed minutes — both true in every timezone.
  const springUS = local(2026, 3, 8, 12, 0); // Sun 8 Mar 2026, US spring forward
  const springEU = local(2026, 3, 29, 12, 0); // Sun 29 Mar 2026, EU spring forward
  const fallEU = local(2026, 10, 25, 12, 0); // Sun 25 Oct 2026, EU fall back
  const fallUS = local(2026, 11, 1, 12, 0); // Sun 1 Nov 2026, US fall back

  const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

  it("lands `tomorrow` on the next calendar day across every transition", () => {
    expect(ymd(parse("standup tomorrow 2pm", springUS).start!)).toEqual([2026, 3, 9]);
    expect(ymd(parse("standup tomorrow 2pm", springEU).start!)).toEqual([2026, 3, 30]);
    expect(ymd(parse("standup tomorrow 2pm", fallEU).start!)).toEqual([2026, 10, 26]);
    expect(ymd(parse("standup tomorrow 2pm", fallUS).start!)).toEqual([2026, 11, 2]);
  });

  it("keeps the wall-clock hour intact across a transition", () => {
    for (const now of [springUS, springEU, fallEU, fallUS]) {
      const r = parse("standup tomorrow 2pm", now);
      expect(r.start!.getHours()).toBe(14);
      expect(r.end!.getHours()).toBe(14);
      expect(r.end!.getMinutes()).toBe(30);
    }
  });

  it("counts `next friday` as exactly seven days past the bare reading", () => {
    for (const now of [springUS, springEU, fallEU, fallUS]) {
      const bare = parse("demo friday", now).start!;
      const next = parse("demo next friday", now).start!;
      // Day-of-week identity is the real invariant; the ms gap can differ by an
      // hour on a transition week, which is exactly why day maths uses the
      // Date constructor rather than adding 86400000.
      expect(next.getDay()).toBe(bare.getDay());
      expect(Math.round((next.getTime() - bare.getTime()) / 3600000)).toBeGreaterThanOrEqual(167);
      expect(Math.round((next.getTime() - bare.getTime()) / 3600000)).toBeLessThanOrEqual(169);
    }
  });

  it("makes a duration a true elapsed duration on a transition day", () => {
    for (const now of [springUS, springEU, fallEU, fallUS]) {
      const r = parse("focus for 90 minutes at 2pm", now);
      expect(r.end!.getTime() - r.start!.getTime()).toBe(90 * 60000);
      expect(r.durationMin).toBe(90);
    }
  });

  it("keeps a same-day range on the same calendar day", () => {
    for (const now of [springUS, springEU, fallEU, fallUS]) {
      const r = parse("review 2pm-4pm", now);
      expect(ymd(r.start!)).toEqual(ymd(r.end!));
      expect(r.start!.getHours()).toBe(14);
      expect(r.end!.getHours()).toBe(16);
    }
  });
});

/* -------------------------------------------------------------------------- */

describe("the audited phrases", () => {
  // [phrase, when, title, tokens, ignored]
  it.each([
    ["Design sync tomorrow 3-4pm for 90 minutes", "2026-08-08 15:00 → 2026-08-08 16:00", "Design sync", "date:tomorrow | time:3-4pm", "duration:for 90 minutes"],
    ["lunch with sam@acme.com tomorrow 1pm at Padella", "2026-08-08 13:00 → 2026-08-08 13:30", "lunch", "attendee:with sam@acme.com | date:tomorrow | time:1pm | location:at Padella", ""],
    ["review 1-2pm for 30min", "2026-08-07 13:00 → 2026-08-07 14:00", "review", "time:1-2pm", "duration:for 30min"],
    ["standup in the Blue Room friday 9am", "2026-08-07 09:00 → 2026-08-07 09:30", "standup", "location:in the Blue Room | date:friday | time:9am", ""],
    ["training in Python tomorrow 10am", "2026-08-08 10:00 → 2026-08-08 10:30", "training in Python", "date:tomorrow | time:10am", ""],
    ["sync in 10 minutes", "2026-08-07 10:22 → 2026-08-07 10:52", "sync", "time:in 10 minutes", ""],
    ["lunch in London friday noon", "2026-08-07 12:00 → 2026-08-07 12:30", "lunch in London", "date:friday | time:noon", ""],
    ["offsite in Berlin office next monday", "2026-08-17 all day", "offsite", "location:in Berlin office | date:next monday", ""],
    ["dinner at 7", "2026-08-07 19:00 → 2026-08-07 19:30", "dinner", "time:at 7", ""],
    ["call mom 2pm-1pm", "2026-08-07 14:00 → 2026-08-07 14:30", "call mom", "time:2pm", "time:-1pm"],
    ["flight 11pm-5am friday", "2026-08-07 23:00 → 2026-08-08 05:00", "flight", "time:11pm-5am | date:friday", ""],
    ["Q3 planning 12 aug 2-4", "2026-08-12 all day", "Q3 planning 2-4", "date:12 aug", ""],
    ["coffee @Padella 3pm for 45 minutes", "2026-08-07 15:00 → 2026-08-07 15:45", "coffee", "location:@Padella | time:3pm | duration:for 45 minutes", ""],
    ["all day conference 10/15", "2026-10-15 all day", "conference", "date:all day | date:10/15", ""],
    ["meeting in room 4b at 3pm", "2026-08-07 15:00 → 2026-08-07 15:30", "meeting", "location:in room 4b | time:at 3pm", ""],
    ["1:1 with ryan@example.com thursday 9:30", "2026-08-13 09:30 → 2026-08-13 10:00", "1:1", "attendee:with ryan@example.com | date:thursday | time:9:30", ""],
    ["gym tonight", "2026-08-07 19:00 → 2026-08-07 19:30", "gym", "date:tonight", ""],
    ["review 5m docs tomorrow", "2026-08-08 09:00 → 2026-08-08 09:05", "review docs", "duration:5m | date:tomorrow", ""],
    ["pick up kids at 3 at school", "2026-08-07 15:00 → 2026-08-07 15:30", "pick up kids", "time:at 3 | location:at school", ""],
    ["team lunch 12:30 for 1.5 hours at the office", "2026-08-07 12:30 → 2026-08-07 14:00", "team lunch", "time:12:30 | duration:for 1.5 hours | location:at the office", ""],
    ["Demo for 20 people friday 2pm", "2026-08-07 14:00 → 2026-08-07 14:30", "Demo for 20 people", "date:friday | time:2pm", ""],
    ["May review may 5 at 10am", "2027-05-05 10:00 → 2027-05-05 10:30", "May review", "date:may 5 | time:at 10am", ""],
    ["Budget 2025 review tomorrow at 9", "2026-08-08 09:00 → 2026-08-08 09:30", "Budget 2025 review", "date:tomorrow | time:at 9", ""],
    ["call at 9 tomorrow for an hour", "2026-08-08 09:00 → 2026-08-08 10:00", "call", "time:at 9 | date:tomorrow | duration:for an hour", ""],
    ["watch 2h movie saturday 8pm", "2026-08-08 20:00 → 2026-08-08 22:00", "watch movie", "duration:2h | date:saturday | time:8pm", ""],
    ["board meeting tomorrow 3pm-4pm 1 hour", "2026-08-08 15:00 → 2026-08-08 16:00", "board meeting", "date:tomorrow | time:3pm-4pm", "duration:1 hour"],
    ["lunch in an hour", "2026-08-07 11:12 → 2026-08-07 11:42", "lunch", "time:in an hour", ""],
    ["kickoff next week", "2026-08-14 all day", "kickoff", "date:next week", ""],
    ["retro friday afternoon", "2026-08-07 14:00 → 2026-08-07 14:30", "retro", "date:friday | date:afternoon", ""],
    ["sprint 2 to 4 planning tomorrow", "2026-08-08 all day", "sprint 2 to 4 planning", "date:tomorrow", ""],
    ["interview at Sat Bains saturday 7pm", "2026-08-08 19:00 → 2026-08-08 19:30", "interview", "location:at Sat Bains | date:saturday | time:7pm", ""],
    ["deploy from 10 to 11:30 tomorrow in the main conference room", "2026-08-08 10:00 → 2026-08-08 11:30", "deploy", "time:from 10 to 11:30 | date:tomorrow | location:in the main conference room", ""],
    ["workshop tomorrow for 2 hours", "2026-08-08 09:00 → 2026-08-08 11:00", "workshop", "date:tomorrow | duration:for 2 hours", ""],
    ["offsite friday 90 minutes", "2026-08-07 10:30 → 2026-08-07 12:00", "offsite", "date:friday | duration:90 minutes", ""],
  ])("%s", (phrase, expected, title, tokens, ignored) => {
    const r = parse(phrase);
    expect(when(r)).toBe(expected);
    expect(r.title).toBe(title);
    expect(kinds(r.tokens)).toBe(tokens);
    expect(kinds(r.ignored)).toBe(ignored);
  });

  it("carries the place and the guests of the audited phrases", () => {
    expect(parse("lunch with sam@acme.com tomorrow 1pm at Padella")).toMatchObject({
      location: "Padella",
      attendees: ["sam@acme.com"],
    });
    expect(parse("offsite in Berlin office next monday").location).toBe("Berlin office");
    expect(parse("pick up kids at 3 at school").location).toBe("school");
    expect(parse("training in Python tomorrow 10am").location).toBeNull();
    expect(parse("lunch in London friday noon").location).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("invariants across a broad corpus", () => {
  // what the highlight promises: [phrase, day, start time, length]; null when no token of that kind is highlighted
  const MEANT: [string, string | null, string | null, number | null][] = [
    ["", null, null, null],
    ["   ", null, null, null],
    ["book flight", null, null, null],
    ["at at at", null, null, null],
    ["lunch with sam@example.com tomorrow 1pm", "2026-08-08", "13:00", null],
    ["standup 9am", null, "09:00", null],
    ["call at 3", null, "15:00", null],
    ["sync 13:00", null, "13:00", null],
    ["lunch noon", null, "12:00", null],
    ["deploy midnight", null, "00:00", null],
    ["review 1-2pm", null, "13:00", null],
    ["review 1pm-2:30pm", null, "13:00", null],
    ["block from 2 to 4", null, "14:00", null],
    ["focus 9am to 10:30", null, "09:00", null],
    ["drinks 10pm-1am", null, "22:00", null],
    ["review 2pm-1pm", null, "14:00", null],
    ["coffee for 30min at 3pm", null, "15:00", 30],
    ["walk for an hour at 2pm", null, "14:00", 60],
    ["today", "2026-08-07", null, null],
    ["tomorrow", "2026-08-08", null, null],
    ["drinks tonight", "2026-08-07", null, null],
    ["nap this afternoon", "2026-08-07", null, null],
    ["retro next week", "2026-08-14", null, null],
    ["1:1 mon 2pm", "2026-08-10", "14:00", null],
    ["demo next friday", "2026-08-14", null, null],
    ["demo this tuesday", "2026-08-11", null, null],
    ["trip on 12 Aug", "2026-08-12", null, null],
    ["trip Aug 12", "2026-08-12", null, null],
    ["trip 12/08", "2026-12-08", null, null],
    ["offsite all day tomorrow", "2026-08-08", null, null],
    ["lunch at Padella tomorrow 1pm", "2026-08-08", "13:00", null],
    ["dinner @ Padella", null, null, null],
    ["ping noon@example.com", null, null, null],
    ["review tomorrow morning", "2026-08-08", null, null],
    ["Design sync tomorrow 3-4pm in the Blue Room for 90 minutes", "2026-08-08", "15:00", null],
    ["drinks 10pm-1am for 2 hours", null, "22:00", null],
    ["lunch in London", null, null, null],
    ["trip in March", null, null, null],

    ["Design sync tomorrow 3-4pm for 90 minutes", "2026-08-08", "15:00", null],
    ["lunch with sam@acme.com tomorrow 1pm at Padella", "2026-08-08", "13:00", null],
    ["review 1-2pm for 30min", null, "13:00", null],
    ["standup in the Blue Room friday 9am", "2026-08-07", "09:00", null],
    ["training in Python tomorrow 10am", "2026-08-08", "10:00", null],
    ["sync in 10 minutes", null, "10:22", null],
    ["lunch in London friday noon", "2026-08-07", "12:00", null],
    ["offsite in Berlin office next monday", "2026-08-17", null, null],
    ["dinner at 7", null, "19:00", null],
    ["call mom 2pm-1pm", null, "14:00", null],
    ["flight 11pm-5am friday", "2026-08-07", "23:00", null],
    ["Q3 planning 12 aug 2-4", "2026-08-12", null, null],
    ["coffee @Padella 3pm for 45 minutes", null, "15:00", 45],
    ["all day conference 10/15", "2026-10-15", null, null],
    ["meeting in room 4b at 3pm", null, "15:00", null],
    ["1:1 with ryan@example.com thursday 9:30", "2026-08-13", "09:30", null],
    ["gym tonight", "2026-08-07", null, null],
    ["review 5m docs tomorrow", "2026-08-08", null, 5],
    ["pick up kids at 3 at school", null, "15:00", null],
    ["team lunch 12:30 for 1.5 hours at the office", null, "12:30", 90],
    ["Demo for 20 people friday 2pm", "2026-08-07", "14:00", null],
    ["May review may 5 at 10am", "2027-05-05", "10:00", null],
    ["Budget 2025 review tomorrow at 9", "2026-08-08", "09:00", null],
    ["call at 9 tomorrow for an hour", "2026-08-08", "09:00", 60],
    ["watch 2h movie saturday 8pm", "2026-08-08", "20:00", 120],
    ["board meeting tomorrow 3pm-4pm 1 hour", "2026-08-08", "15:00", null],
    ["lunch in an hour", null, "11:12", null],
    ["kickoff next week", "2026-08-14", null, null],
    ["retro friday afternoon", "2026-08-07", null, null],
    ["sprint 2 to 4 planning tomorrow", "2026-08-08", null, null],
    ["interview at Sat Bains saturday 7pm", "2026-08-08", "19:00", null],
    ["deploy from 10 to 11:30 tomorrow in the main conference room", "2026-08-08", "10:00", null],
    ["workshop tomorrow for 2 hours", "2026-08-08", null, 120],
    ["offsite friday 90 minutes", "2026-08-07", null, 90],

    ["offsite all day tomorrow 2pm", "2026-08-08", null, null],
    ["offsite all day for 2 hours", "2026-08-07", null, null],
    ["gym for 1h for 2h", null, null, 60],
    ["lunch tomorrow sunday", "2026-08-08", null, null],
    ["standup tomorrow morning 9am", "2026-08-08", "09:00", null],
    ["call tomorrow in 2 hours", "2026-08-08", "12:12", null],

    ["standup 7:30", null, "07:30", null],
    ["from 7 to 9", null, "07:00", null],
    ["drinks 8", null, "20:00", null],
    ["lunch at 1", null, "13:00", null],
    ["tonight 9", "2026-08-07", "21:00", null],
    ["dinner 7-9", null, "19:00", null],
    ["dinner 2-4 people", null, null, null],
    ["1 hour 30 minutes sync", null, null, 90],
    ["sync 3pm for 1 hour and 30 minutes", null, "15:00", 90],
    ["review 1-2pm for 1 hour 30 minutes", null, "13:00", null],
    ["sync in 1 hour 30 minutes", null, "11:42", null],
  ];
  const corpus = MEANT.map(([phrase]) => phrase);

  it.each(MEANT)("applies every highlighted token, and nothing it does not highlight (%j)", (phrase, day, time, minutes) => {
    const r = parse(phrase);
    const has = (kind: QuickAddToken["kind"]) => r.tokens.some((t) => t.kind === kind);

    expect(has("date")).toBe(day !== null);
    expect(has("time")).toBe(time !== null);
    expect(has("duration")).toBe(minutes !== null);
    expect(has("location")).toBe(r.location != null);
    expect(has("attendee")).toBe(r.attendees.length > 0);

    for (const t of r.tokens) {
      if (t.kind === "date") expect(isoDay(r.start!)).toBe(day);
      if (t.kind === "date" && /^all/i.test(t.text)) expect(r.allDay).toBe(true);
      if (t.kind === "time") expect([r.allDay, hm(r.start!)]).toEqual([false, time]);
      if (t.kind === "duration") expect(r.durationMin).toBe(minutes);
      if (t.kind === "location") expect(t.text).toContain(r.location);
      if (t.kind === "attendee") {
        expect(r.attendees.some((a) => t.text.toLowerCase().includes(a.toLowerCase()))).toBe(true);
      }
    }

    let prevEnd = 0;
    for (const t of [...r.tokens, ...r.ignored].sort((a, b) => a.start - b.start)) {
      expect(t.start).toBeGreaterThanOrEqual(prevEnd);
      expect(phrase.slice(t.start, t.end)).toBe(t.text);
      prevEnd = t.end;
    }
    for (const t of r.ignored) expect(r.title).not.toContain(t.text);
  });

  it("never returns a start after its end", () => {
    for (const input of corpus) {
      const r = parse(input);
      if (!r.start || !r.end) continue;
      expect(r.end.getTime()).toBeGreaterThanOrEqual(r.start.getTime());
    }
  });

  it("always reports a non-negative duration for timed results", () => {
    for (const input of corpus) {
      const r = parse(input);
      if (r.allDay) expect(r.durationMin).toBeNull();
      else if (r.start) expect(r.durationMin).toBeGreaterThan(0);
    }
  });

  it("reports tokens that are always in-bounds, sorted, and disjoint", () => {
    for (const input of corpus) {
      const r = parse(input);
      let prevEnd = 0;
      for (const t of r.tokens) {
        expect(t.start).toBeGreaterThanOrEqual(prevEnd);
        expect(t.end).toBeLessThanOrEqual(input.length);
        expect(input.slice(t.start, t.end)).toBe(t.text);
        prevEnd = t.end;
      }
    }
  });

  it("only reports `none` when there are no tokens at all", () => {
    for (const input of corpus) {
      const r = parse(input);
      expect(r.confidence === "none").toBe(r.tokens.length === 0);
    }
  });

  it("zeroes seconds and milliseconds on every date it returns", () => {
    for (const input of corpus) {
      const r = parse(input, local(2026, 8, 7, 10, 12));
      for (const d of [r.start, r.end]) {
        if (!d) continue;
        expect(d.getSeconds()).toBe(0);
        expect(d.getMilliseconds()).toBe(0);
      }
    }
  });

  it("is a pure function of its inputs", () => {
    for (const input of corpus) {
      expect(parse(input)).toEqual(parse(input));
    }
  });
});

describe("compound lengths", () => {
  it.each([
    ["1 hour 30 minutes sync", 90, "duration:1 hour 30 minutes@0-17", "sync"],
    ["sync 1h 30m", 90, "duration:1h 30m@5-11", "sync"],
    ["sync 1h30m", 90, "duration:1h30m@5-10", "sync"],
    ["sync for 1 hour and 30 minutes", 90, "duration:for 1 hour and 30 minutes@5-30", "sync"],
    ["sync for an hour and 15 minutes", 75, "duration:for an hour and 15 minutes@5-31", "sync"],
    ["workshop 2 hrs 45 mins", 165, "duration:2 hrs 45 mins@9-22", "workshop"],
    ["sync 1.5 hours", 90, "duration:1.5 hours@5-14", "sync"],
    ["sync 1 hr 30 min", 90, "duration:1 hr 30 min@5-16", "sync"],
    ["sync 90 minutes", 90, "duration:90 minutes@5-15", "sync"],
  ])("sums adjacent hours and minutes into one length (%s)", (input, minutes, token, title) => {
    const r = parse(input);
    expect(r.durationMin).toBe(minutes);
    expect(tokenSummary(r)).toEqual([token]);
    expect(r.ignored).toEqual([]);
    expect(r.title).toBe(title);
  });

  it("applies a compound length from a start time", () => {
    const r = parse("sync 3pm for 1 hour 30 minutes");
    expect(span(r)).toEqual([local(2026, 8, 7, 15, 0), local(2026, 8, 7, 16, 30)]);
  });

  it("still ignores a second, separate length", () => {
    const r = parse("gym for 1h for 2h");
    expect(r.durationMin).toBe(60);
    expect(r.ignored.map((t) => t.text)).toEqual(["for 2h"]);
  });

  it("reads a compound after `in` as one offset from now", () => {
    const r = parse("sync in 1 hour 30 minutes");
    expect(span(r)).toEqual([local(2026, 8, 7, 11, 42), local(2026, 8, 7, 12, 12)]);
    expect(tokenSummary(r)).toEqual(["time:in 1 hour 30 minutes@5-25"]);
    expect(r.title).toBe("sync");
  });

  it("needs a spelled-out unit after `a` / `an`", () => {
    const r = parse("ah 30m");
    expect(r.durationMin).toBe(30);
    expect(r.title).toBe("ah");
  });

  it("does not sum across a range: the range stays authoritative", () => {
    const r = parse("review 1-2pm for 1 hour 30 minutes");
    expect(r.durationMin).toBe(60);
    expect(r.ignored.map((t) => t.text)).toEqual(["for 1 hour 30 minutes"]);
    expect(r.title).toBe("review");
  });
});
