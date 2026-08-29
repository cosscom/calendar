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
const tokenSummary = (r: QuickAddResult) =>
  r.tokens.map((t) => `${t.kind}:${t.text}@${t.start}-${t.end}`);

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

  it("reads a bare 7–11 as morning", () => {
    // 09:00 has already passed at 10:12, so it rolls to tomorrow — the hour is
    // what this test is about.
    const r = parse("call at 9");
    expect(r.start!.getHours()).toBe(9);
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

describe("invariants across a broad corpus", () => {
  const corpus = [
    "",
    "   ",
    "book flight",
    "at at at",
    "lunch with sam@example.com tomorrow 1pm",
    "standup 9am",
    "call at 3",
    "sync 13:00",
    "lunch noon",
    "deploy midnight",
    "review 1-2pm",
    "review 1pm-2:30pm",
    "block from 2 to 4",
    "focus 9am to 10:30",
    "drinks 10pm-1am",
    "review 2pm-1pm",
    "coffee for 30min at 3pm",
    "walk for an hour at 2pm",
    "today",
    "tomorrow",
    "drinks tonight",
    "nap this afternoon",
    "retro next week",
    "1:1 mon 2pm",
    "demo next friday",
    "demo this tuesday",
    "trip on 12 Aug",
    "trip Aug 12",
    "trip 12/08",
    "offsite all day tomorrow",
    "lunch at Padella tomorrow 1pm",
    "dinner @ Padella",
    "ping noon@example.com",
    "review tomorrow morning",
  ];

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
