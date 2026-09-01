import { describe, expect, it } from "vitest";
import {
  instantAt,
  parseInstant,
  resolveView,
  type CalEvent,
  type Instant,
  type PlacedEvent,
  asPlacementId,
} from "./calendar-types";
import { toICS } from "./ics";
import {
  parseContentLine,
  parseICS,
  parseICSDateValue,
  parseICSDuration,
  unescapeText,
  unfoldICS,
} from "./ics-import";

/** Wrap VEVENT bodies in a minimal, CRLF-joined VCALENDAR envelope. */
const doc = (...body: string[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//test//EN",
    "BEGIN:VEVENT",
    ...body,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n") + "\r\n";

const one = (...body: string[]): CalEvent => {
  const { events } = parseICS(doc(...body));
  expect(events).toHaveLength(1);
  return events[0];
};

/* ────────────────────────────────────────────────────────────────────
   Lexing
   ──────────────────────────────────────────────────────────────────── */

describe("unfoldICS", () => {
  it("rejoins a folded line, dropping exactly one leading space", () => {
    expect(unfoldICS("SUMMARY:hello\r\n  world")).toEqual(["SUMMARY:hello world"]);
  });

  it("unfolds on a tab as well as a space", () => {
    expect(unfoldICS("SUMMARY:a\r\n\tb")).toEqual(["SUMMARY:ab"]);
  });

  it("rejoins many continuations of one logical line", () => {
    expect(unfoldICS("A:1\r\n 2\r\n 3\r\n 4")).toEqual(["A:1234"]);
  });

  it("accepts CRLF, bare LF and bare CR", () => {
    expect(unfoldICS("A:1\nB:2\rC:3\r\nD:4")).toEqual(["A:1", "B:2", "C:3", "D:4"]);
  });

  it("drops blank lines but keeps a folded blank continuation", () => {
    expect(unfoldICS("A:1\r\n\r\nB:2")).toEqual(["A:1", "B:2"]);
    expect(unfoldICS("A:1\r\n  ")).toEqual(["A:1 "]);
  });

  it("strips a UTF-8 BOM so the first property name survives", () => {
    expect(unfoldICS("﻿BEGIN:VCALENDAR")).toEqual(["BEGIN:VCALENDAR"]);
  });

  it("keeps a stray continuation with nothing to continue", () => {
    expect(unfoldICS(" orphan")).toEqual(["orphan"]);
  });
});

describe("parseContentLine", () => {
  it("splits name, params and value", () => {
    expect(parseContentLine("DTSTART;VALUE=DATE:20260807")).toEqual({
      name: "DTSTART",
      params: { VALUE: "DATE" },
      value: "20260807",
    });
  });

  it("upper-cases names and param names but not values", () => {
    expect(parseContentLine("summary;x-thing=Keep:Hello")).toEqual({
      name: "SUMMARY",
      params: { "X-THING": "Keep" },
      value: "Hello",
    });
  });

  it("ignores colons and semicolons inside a quoted param", () => {
    const cl = parseContentLine('ATTENDEE;CN="Ito, Dana; Ms":mailto:d@x.com')!;
    expect(cl.name).toBe("ATTENDEE");
    expect(cl.params.CN).toBe("Ito, Dana; Ms");
    expect(cl.value).toBe("mailto:d@x.com");
  });

  it("keeps everything after the first unquoted colon, colons included", () => {
    expect(parseContentLine("URL:https://x.com/a:b")!.value).toBe("https://x.com/a:b");
  });

  it("decodes RFC 6868 caret escapes in params", () => {
    expect(parseContentLine("ATTENDEE;CN=^'Q^'^n2^^3:mailto:a@b")!.params.CN).toBe(
      '"Q"\n2^3',
    );
  });

  it("returns null for a line with no colon, or an empty name", () => {
    expect(parseContentLine("GARBAGE")).toBeNull();
    expect(parseContentLine(":value")).toBeNull();
  });
});

describe("unescapeText", () => {
  it("decodes the four escapes ics.ts emits", () => {
    expect(unescapeText("a\\, b\\; c\\nd\\\\e")).toBe("a, b; c\nd\\e");
  });

  it("treats \\N as a newline too", () => {
    expect(unescapeText("a\\Nb")).toBe("a\nb");
  });

  it("does not turn an escaped backslash + n into a newline", () => {
    // `\\n` is a literal backslash then an `n` — the bug a replace chain has
    expect(unescapeText("a\\\\nb")).toBe("a\\nb");
  });

  it("keeps an unknown escape rather than eating the backslash", () => {
    expect(unescapeText("a\\qb")).toBe("a\\qb");
  });

  it("keeps a trailing lone backslash", () => {
    expect(unescapeText("a\\")).toBe("a\\");
  });
});

/* ────────────────────────────────────────────────────────────────────
   Dates
   ──────────────────────────────────────────────────────────────────── */

describe("parseICSDateValue", () => {
  it("reads a date-only value as a calendar day", () => {
    expect(parseICSDateValue("20260807")).toEqual({
      instant: "2026-08-07",
      dateOnly: true,
    });
  });

  it("reads a floating date-time as local wall clock", () => {
    const got = parseICSDateValue("20260807T093000")!;
    expect(got.dateOnly).toBe(false);
    expect(parseInstant(got.instant)).toBe(
      new Date(2026, 7, 7, 9, 30, 0).getTime(),
    );
  });

  it("converts a UTC value exactly", () => {
    const got = parseICSDateValue("20260807T080000Z")!;
    expect(parseInstant(got.instant)).toBe(Date.UTC(2026, 7, 7, 8, 0, 0));
  });

  it("normalises hour 24 to midnight the next day", () => {
    const got = parseICSDateValue("20260807T240000")!;
    expect(parseInstant(got.instant)).toBe(new Date(2026, 7, 8, 0, 0, 0).getTime());
  });

  it("preserves a TZID param rather than resolving it", () => {
    expect(parseICSDateValue("20260807T090000", { TZID: "Europe/London" })!.tzid).toBe(
      "Europe/London",
    );
  });

  it("lets VALUE=DATE win over a date-time value", () => {
    expect(parseICSDateValue("20260807T090000", { VALUE: "DATE" })).toMatchObject({
      instant: "2026-08-07",
      dateOnly: true,
    });
  });

  it("is null for anything that isn't a defined form", () => {
    for (const v of ["", "2026-08-07", "nonsense", "202608", "20260807T0900"])
      expect(parseICSDateValue(v)).toBeNull();
  });
});

describe("parseICSDuration", () => {
  it("reads weeks, days and clock parts", () => {
    expect(parseICSDuration("PT30M")).toBe(30);
    expect(parseICSDuration("PT1H30M")).toBe(90);
    expect(parseICSDuration("P1D")).toBe(1440);
    expect(parseICSDuration("P2W")).toBe(2 * 7 * 1440);
    expect(parseICSDuration("P1DT2H")).toBe(1440 + 120);
  });

  it("rounds seconds to the nearest minute", () => {
    expect(parseICSDuration("PT90S")).toBe(2);
  });

  it("honours a negative sign", () => {
    expect(parseICSDuration("-PT15M")).toBe(-15);
  });

  it("is null for a non-duration or a bare P", () => {
    expect(parseICSDuration("P")).toBeNull();
    expect(parseICSDuration("30M")).toBeNull();
    expect(parseICSDuration("")).toBeNull();
  });
});

/* ────────────────────────────────────────────────────────────────────
   Events
   ──────────────────────────────────────────────────────────────────── */

describe("parseICS — timed events", () => {
  it("builds a timed event from DTSTART/DTEND", () => {
    const e = one(
      "UID:abc",
      "SUMMARY:Standup",
      "DTSTART:20260807T090000",
      "DTEND:20260807T093000",
    );
    expect(e).toMatchObject({ id: "abc", title: "Standup", allDay: false });
    expect(parseInstant(e.end) - parseInstant(e.start)).toBe(30 * 60_000);
  });

  it("uses DURATION when DTEND is missing", () => {
    const e = one("DTSTART:20260807T090000", "DURATION:PT45M");
    expect(parseInstant(e.end) - parseInstant(e.start)).toBe(45 * 60_000);
  });

  it("defaults the duration when both DTEND and DURATION are missing", () => {
    const { events, warnings } = parseICS(doc("DTSTART:20260807T090000"));
    expect(parseInstant(events[0].end) - parseInstant(events[0].start)).toBe(
      60 * 60_000,
    );
    expect(warnings.some((w) => w.what === "DTEND")).toBe(true);
  });

  it("honours defaultDurationMinutes", () => {
    const { events } = parseICS(doc("DTSTART:20260807T090000"), {
      defaultDurationMinutes: 15,
    });
    expect(parseInstant(events[0].end) - parseInstant(events[0].start)).toBe(
      15 * 60_000,
    );
  });

  it("repairs a DTEND that is not after DTSTART", () => {
    const { events, warnings } = parseICS(
      doc("DTSTART:20260807T090000", "DTEND:20260807T080000"),
    );
    expect(parseInstant(events[0].end)).toBeGreaterThan(
      parseInstant(events[0].start),
    );
    expect(warnings.some((w) => w.reason.includes("not after DTSTART"))).toBe(true);
  });

  it("titles an event with no SUMMARY 'Untitled'", () => {
    expect(one("DTSTART:20260807T090000").title).toBe("Untitled");
  });

  it("keeps an event that runs past midnight as one event", () => {
    const e = one("DTSTART:20260807T230000", "DTEND:20260808T010000");
    expect(parseInstant(e.end) - parseInstant(e.start)).toBe(2 * 3_600_000);
  });
});

describe("parseICS — all-day events", () => {
  it("keeps the EXCLUSIVE date-only DTEND untouched", () => {
    const e = one(
      "DTSTART;VALUE=DATE:20260807",
      "DTEND;VALUE=DATE:20260809",
      "SUMMARY:OOO",
    );
    expect(e).toMatchObject({ allDay: true, start: "2026-08-07", end: "2026-08-09" });
  });

  it("gives a single-day all-day event an exclusive end when DTEND is missing", () => {
    expect(one("DTSTART;VALUE=DATE:20260807")).toMatchObject({
      start: "2026-08-07",
      end: "2026-08-08",
    });
  });

  it("reads a bare 8-digit value as all-day even without VALUE=DATE", () => {
    expect(one("DTSTART:20260807").allDay).toBe(true);
  });

  it("adds a DURATION in whole days", () => {
    expect(one("DTSTART;VALUE=DATE:20260807", "DURATION:P3D")).toMatchObject({
      end: "2026-08-10",
    });
  });

  it("clamps a backwards all-day span to a single day", () => {
    const { events, warnings } = parseICS(
      doc("DTSTART;VALUE=DATE:20260807", "DTEND;VALUE=DATE:20260801"),
    );
    expect(events[0].end).toBe("2026-08-08");
    expect(warnings.some((w) => w.what === "DTEND")).toBe(true);
  });
});

describe("parseICS — content", () => {
  it("unescapes SUMMARY, DESCRIPTION and LOCATION", () => {
    const e = one(
      "DTSTART:20260807T090000",
      "SUMMARY:Lunch\\, maybe",
      "DESCRIPTION:line one\\nline two\\; ok",
      "LOCATION:Padella\\, Borough Market",
    );
    expect(e.title).toBe("Lunch, maybe");
    expect(e.description).toBe("line one\nline two; ok");
    expect(e.location).toBe("Padella, Borough Market");
  });

  it("maps URL onto meetingUrl, unescaped", () => {
    expect(one("DTSTART:20260807T090000", "URL:https://meet.example.com/a-b-c").meetingUrl).toBe(
      "https://meet.example.com/a-b-c",
    );
  });

  it("reads attendees with CN, PARTSTAT and ROLE", () => {
    const e = one(
      "DTSTART:20260807T090000",
      'ATTENDEE;CN="Ryan Patel";PARTSTAT=ACCEPTED:mailto:ryan@example.com',
      "ATTENDEE;PARTSTAT=NEEDS-ACTION;ROLE=OPT-PARTICIPANT:MAILTO:notes@example.com",
      "ATTENDEE;PARTSTAT=DECLINED:mailto:dana@example.com",
    );
    expect(e.attendees).toEqual([
      { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
      { email: "notes@example.com", status: "pending", optional: true },
      { email: "dana@example.com", status: "declined" },
    ]);
  });

  it("keeps an unknown PARTSTAT off the attendee rather than guessing", () => {
    const e = one("DTSTART:20260807T090000", "ATTENDEE;PARTSTAT=DELEGATED:mailto:a@b");
    expect(e.attendees).toEqual([{ email: "a@b" }]);
  });

  it("maps TRANSP:TRANSPARENT to busy: false and OPAQUE to the default", () => {
    expect(one("DTSTART:20260807T090000", "TRANSP:TRANSPARENT").busy).toBe(false);
    expect(one("DTSTART:20260807T090000", "TRANSP:OPAQUE").busy).toBeUndefined();
  });

  it("stores RRULE raw, including rules the builder can't express", () => {
    expect(one("DTSTART:20260807T090000", "RRULE:FREQ=YEARLY;BYWEEKNO=32").rrule).toBe(
      "FREQ=YEARLY;BYWEEKNO=32",
    );
  });

  it("stamps the configured colour and calendarId on every event", () => {
    const { events } = parseICS(doc("DTSTART:20260807T090000"), {
      color: "violet",
      calendarId: "work",
    });
    expect(events[0]).toMatchObject({ color: "violet", calendarId: "work" });
  });

  it("preserves a TZID on timeZone and warns", () => {
    const { events, warnings } = parseICS(
      doc("DTSTART;TZID=America/New_York:20260807T090000"),
    );
    expect(events[0].timeZone).toBe("America/New_York");
    expect(warnings.some((w) => w.what === "TZID")).toBe(true);
  });
});

describe("parseICS — identity", () => {
  it("uses the UID verbatim, so a re-import updates rather than duplicates", () => {
    expect(one("UID:evt-1@example.com", "DTSTART:20260807T090000").id).toBe(
      "evt-1@example.com",
    );
  });

  it("applies idPrefix and uidToId", () => {
    const { events } = parseICS(doc("UID:abc@kloq", "DTSTART:20260807T090000"), {
      idPrefix: "imp:",
      uidToId: (u) => u.replace(/@kloq$/, ""),
    });
    expect(events[0].id).toBe("imp:abc");
  });

  it("generates ids for events with no UID", () => {
    const { events } = parseICS(
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "DTSTART:20260807T090000",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "DTSTART:20260808T090000",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(events.map((e) => e.id)).toEqual(["imported-1", "imported-2"]);
  });

  it("suffixes a duplicate UID rather than shipping two events with one id", () => {
    const { events, warnings } = parseICS(
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "UID:same",
        "DTSTART:20260807T090000",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:same",
        "DTSTART:20260808T090000",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(events.map((e) => e.id)).toEqual(["same", "same-2"]);
    expect(warnings.some((w) => w.what === "UID")).toBe(true);
  });
});

describe("parseICS — skip, don't guess", () => {
  it("skips a VEVENT with no DTSTART", () => {
    const { events, skipped } = parseICS(doc("UID:x", "SUMMARY:When?"));
    expect(events).toHaveLength(0);
    expect(skipped[0]).toMatchObject({ what: "VEVENT", uid: "x" });
  });

  it("skips a VEVENT whose DTSTART can't be parsed", () => {
    const { events, skipped } = parseICS(doc("DTSTART:tomorrow-ish"));
    expect(events).toHaveLength(0);
    expect(skipped.some((s) => s.what === "DTSTART")).toBe(true);
  });

  it("skips a cancelled event", () => {
    const { events, skipped } = parseICS(
      doc("UID:x", "DTSTART:20260807T090000", "STATUS:CANCELLED"),
    );
    expect(events).toHaveLength(0);
    expect(skipped.some((s) => s.reason.includes("CANCELLED"))).toBe(true);
  });

  it("skips a RECURRENCE-ID override", () => {
    const { events, skipped } = parseICS(
      doc("DTSTART:20260807T090000", "RECURRENCE-ID:20260807T090000"),
    );
    expect(events).toHaveLength(0);
    expect(skipped.some((s) => s.what === "RECURRENCE-ID")).toBe(true);
  });

  it("reports VTODO/VJOURNAL/VFREEBUSY and imports nothing from them", () => {
    const { events, skipped } = parseICS(
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VTODO",
        "UID:t",
        "DTSTART:20260807T090000",
        "SUMMARY:Task",
        "END:VTODO",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(events).toHaveLength(0);
    expect(skipped.some((s) => s.what === "VTODO")).toBe(true);
  });

  it("does not read a VALARM's properties as the event's own", () => {
    const { events, skipped } = parseICS(
      doc(
        "UID:x",
        "DTSTART:20260807T090000",
        "SUMMARY:Real",
        "BEGIN:VALARM",
        "TRIGGER:-PT10M",
        "SUMMARY:Alarm",
        "DESCRIPTION:Reminder",
        "END:VALARM",
      ),
    );
    expect(events[0].title).toBe("Real");
    expect(events[0].description).toBeUndefined();
    expect(skipped.some((s) => s.what === "VALARM")).toBe(true);
  });

  it("reports unrepresented properties without dropping the event", () => {
    const { events, skipped } = parseICS(
      doc(
        "DTSTART:20260807T090000",
        "ORGANIZER:mailto:boss@example.com",
        "CLASS:PRIVATE",
        "X-APPLE-TRAVEL-DURATION:PT20M",
      ),
    );
    expect(events).toHaveLength(1);
    // ORGANIZER is now read into CalEvent.organizer, so it is no longer a skip
    expect(events[0].organizer).toBe("boss@example.com");
    expect(skipped.map((s) => s.what)).toEqual(
      expect.arrayContaining(["CLASS", "X-APPLE-TRAVEL-DURATION"]),
    );
    expect(skipped.map((s) => s.what)).not.toContain("ORGANIZER");
  });

  it("stays quiet about bookkeeping properties", () => {
    const { skipped } = parseICS(
      doc("DTSTART:20260807T090000", "DTSTAMP:20260801T000000Z", "SEQUENCE:3"),
    );
    expect(skipped).toEqual([]);
  });

  it("dedupes repeated skips so the report stays readable", () => {
    const body = ["DTSTART:20260807T090000", "CLASS:PRIVATE"];
    const { skipped } = parseICS(
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        ...body,
        "END:VEVENT",
        "BEGIN:VEVENT",
        ...body,
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    expect(skipped.filter((s) => s.what === "CLASS")).toHaveLength(1);
  });
});

describe("parseICS — malformed input", () => {
  it("never throws on garbage", () => {
    for (const junk of ["", "not a calendar", "\r\n\r\n", "BEGIN:", ":::"])
      expect(() => parseICS(junk)).not.toThrow();
    expect(parseICS("not a calendar").events).toEqual([]);
  });

  it("still imports an unterminated VEVENT, and says so", () => {
    const { events, skipped } = parseICS(
      ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "DTSTART:20260807T090000", "SUMMARY:Cut off"].join(
        "\r\n",
      ),
    );
    expect(events.map((e) => e.title)).toEqual(["Cut off"]);
    expect(skipped.some((s) => s.reason.includes("END:VEVENT"))).toBe(true);
  });

  it("reads a folded SUMMARY as one value", () => {
    const e = one(
      "DTSTART:20260807T090000",
      "SUMMARY:A very long title that got folded across two\r\n  content lines",
    );
    expect(e.title).toBe("A very long title that got folded across two content lines");
  });

  it("keeps going past a line with no colon", () => {
    const { events, skipped } = parseICS(
      doc("DTSTART:20260807T090000", "GARBAGE", "SUMMARY:Fine"),
    );
    expect(events[0].title).toBe("Fine");
    expect(skipped.some((s) => s.reason === "not a content line")).toBe(true);
  });

  it("tolerates a VEVENT outside any VCALENDAR", () => {
    const { events } = parseICS(
      ["BEGIN:VEVENT", "DTSTART:20260807T090000", "SUMMARY:Loose", "END:VEVENT"].join("\r\n"),
    );
    expect(events.map((e) => e.title)).toEqual(["Loose"]);
  });
});

/* ────────────────────────────────────────────────────────────────────
   Round trip through the exporter
   ──────────────────────────────────────────────────────────────────── */

/** Mon 9 Feb 2026 → Sun 15 Feb 2026, local. */
const WEEK = resolveView("week", 1, new Date(2026, 1, 11));

const placed = (source: CalEvent): PlacedEvent => ({
  ...source,
  id: asPlacementId(source.id),
  // a placement's colour is resolved, so it is required where the event's own
  // is optional
  color: source.color ?? "blue",
  allDay: source.allDay === true,
  laneIndex: 0,
  endLaneIndex: 0,
  dayIndex: 0,
  endDayIndex: 0,
  startMin: 0,
  endMin: 0,
  segment: { i: 0, n: 1 },
  source,
});

/** `toICS` writes `UID:<id>@kloq`; strip it back off to compare ids. */
const roundTrip = (source: CalEvent): CalEvent => {
  const { events, skipped } = parseICS(toICS(placed(source)), {
    color: source.color,
    uidToId: (u) => u.replace(/@kloq$/, ""),
  });
  expect(skipped).toEqual([]);
  expect(events).toHaveLength(1);
  return events[0];
};

describe("round trip: toICS → parseICS", () => {
  it("preserves a timed event's id, title, description and instants", () => {
    const source: CalEvent = {
      id: "ev-1",
      title: "Design review",
      description: "Walk the settle springs, frame by frame.",
      color: "violet",
      start: instantAt(WEEK, 1, 13 * 60),
      end: instantAt(WEEK, 1, 14 * 60),
    };
    // the importer always writes the discriminant explicitly; the seeds omit
    // it, and `allDay?: false` makes both spellings the same event
    expect(roundTrip(source)).toEqual({ ...source, allDay: false });
  });

  it("preserves an all-day span, exclusive end and all", () => {
    const source: CalEvent = {
      id: "ev-ooo",
      title: "OOO — Croatia",
      color: "rose",
      allDay: true,
      start: "2026-02-12",
      end: "2026-02-14",
    };
    expect(roundTrip(source)).toMatchObject({
      id: "ev-ooo",
      allDay: true,
      start: "2026-02-12",
      end: "2026-02-14",
    });
  });

  it("survives text that has to be escaped and folded on the way out", () => {
    const source: CalEvent = {
      id: "ev-esc",
      title: "Lunch, dinner; supper \\ and a very long tail that forces the exporter to fold this line across several continuations — including a café, an emoji 🎉 and more",
      description: "one\ntwo, three; four\\five",
      color: "blue",
      start: instantAt(WEEK, 2, 12 * 60),
      end: instantAt(WEEK, 2, 13 * 60),
    };
    const back = roundTrip(source);
    expect(back.title).toBe(source.title);
    expect(back.description).toBe(source.description);
  });

  it("preserves a cross-midnight event's true end", () => {
    const start: Instant = instantAt(WEEK, 4, 23 * 60);
    const source: CalEvent = {
      id: "ev-late",
      title: "Late",
      color: "amber",
      start,
      end: instantAt(WEEK, 5, 60),
    };
    expect(roundTrip(source)).toMatchObject({ start, end: instantAt(WEEK, 5, 60) });
  });

  it("round-trips the whole model, not just the times", () => {
    // the exporter used to emit only UID/DTSTAMP/DTSTART/DTEND/SUMMARY/
    // DESCRIPTION, so a calendar could come IN richer than it could go OUT.
    // toICS now writes LOCATION, URL, RRULE, TRANSP, ORGANIZER and ATTENDEE.
    const source: CalEvent = {
      id: "ev-rich",
      title: "Interview",
      color: "rose",
      location: "Room 4",
      meetingUrl: "https://meet.example.com/x",
      rrule: "FREQ=WEEKLY;BYDAY=MO",
      busy: false,
      organizer: "lead@example.com",
      attendees: [{ email: "a@b.com", status: "accepted" }],
      start: instantAt(WEEK, 3, 15 * 60),
      end: instantAt(WEEK, 3, 15 * 60 + 45),
    };
    const back = roundTrip(source);
    expect(back.location).toBe("Room 4");
    expect(back.meetingUrl).toBe("https://meet.example.com/x");
    expect(back.rrule).toBe("FREQ=WEEKLY;BYDAY=MO");
    expect(back.busy).toBe(false);
    expect(back.attendees).toEqual([
      expect.objectContaining({ email: "a@b.com", status: "accepted" }),
    ]);
  });

  it("round-trips the organiser too", () => {
    const back = roundTrip({
      id: "ev-org",
      title: "Sync",
      color: "blue",
      organizer: "lead@example.com",
      start: instantAt(WEEK, 1, 10 * 60),
      end: instantAt(WEEK, 1, 11 * 60),
    } as CalEvent);
    expect(back.organizer).toBe("lead@example.com");
  });
});
