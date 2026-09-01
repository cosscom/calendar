import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalEvent, Instant, PlacedEvent } from "./calendar-types";
import { asPlacementId, instantAt, resolveView } from "./calendar-types";
import { foldLine, toICS } from "./ics";

/** Mon 9 Feb 2026 → Sun 15 Feb 2026, in local time. */
const WEEK = resolveView("week", 1, new Date(2026, 1, 11));

/**
 * A placed event. `toICS` reads its dates off `source`, the store event, so
 * the placement's column/minute fields are only there to keep the type
 * honest — the assertions below are all about the instants.
 *
 * `col`/`startMin`/`endMin` are a convenience for building a timed source on
 * the sample week; `start`/`end` override them outright for the cases that
 * need a hand-written instant.
 */
const event = ({
  col = 0,
  startMin = 9 * 60,
  endMin = 9 * 60 + 30,
  allDay = false,
  start,
  end,
  ...rest
}: {
  col?: number;
  startMin?: number;
  endMin?: number;
  allDay?: boolean;
  start?: Instant;
  end?: Instant;
  id?: string;
  title?: string;
  description?: string;
  location?: string;
  meetingUrl?: string;
  rrule?: string;
  busy?: boolean;
  organizer?: string;
  attendees?: CalEvent["attendees"];
} = {}): PlacedEvent => {
  const source = {
    id: "ev-1",
    title: "Standup",
    color: "blue" as const,
    ...rest,
    ...(allDay
      ? { allDay: true as const, start: start!, end: end! }
      : {
          start: start ?? instantAt(WEEK, col, startMin),
          end: end ?? instantAt(WEEK, col, endMin),
        }),
  } satisfies CalEvent;
  return {
    ...source,
    id: asPlacementId(source.id),
    allDay,
    laneIndex: col,
    endLaneIndex: col,
    dayIndex: col,
    endDayIndex: col,
    startMin: allDay ? 0 : startMin,
    endMin: allDay ? 0 : endMin,
    segment: { i: 0, n: 1 },
    source,
  };
};

const lines = (ics: string) => ics.split("\r\n");
/** Undo RFC 5545 folding so a field can be read as one logical line. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "");
const field = (ics: string, name: string) =>
  lines(unfold(ics)).find((l) => l.startsWith(name));
const octets = (s: string) => new TextEncoder().encode(s).length;

describe("toICS", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits a CRLF-terminated VCALENDAR envelope", () => {
    const out = toICS(event());
    expect(out.endsWith("\r\n")).toBe(true);
    expect(out.includes("\n\n")).toBe(false);
    expect(out).not.toMatch(/[^\r]\n/); // every LF is preceded by CR
    const l = lines(out);
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l[1]).toBe("VERSION:2.0");
    expect(l[3]).toBe("BEGIN:VEVENT");
    expect(l.at(-3)).toBe("END:VEVENT");
    expect(l.at(-2)).toBe("END:VCALENDAR");
    expect(l.at(-1)).toBe(""); // trailing CRLF
  });

  it("uses the event id for UID and the default PRODID", () => {
    const out = toICS(event({ id: "abc" }));
    expect(field(out, "UID:")).toBe("UID:abc@kloq");
    expect(field(out, "PRODID:")).toBe("PRODID:-//kloq//EN");
    expect(field(toICS(event(), { prodId: "acme" }), "PRODID:")).toBe(
      "PRODID:-//acme//EN",
    );
  });

  it("writes floating local DTSTART/DTEND from the source instants", () => {
    const out = toICS(event({ col: 2, startMin: 9 * 60 + 5, endMin: 17 * 60 }));
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260211T090500");
    expect(field(out, "DTEND:")).toBe("DTEND:20260211T170000");
    // Floating time: no Z suffix, no TZID.
    expect(out).not.toMatch(/DTSTART[^\r]*Z/);
    expect(out).not.toContain("TZID");
  });

  it("zero-pads every component of the timestamp", () => {
    const jan = resolveView("day", 1, new Date(2026, 0, 3));
    const out = toICS(
      event({
        start: instantAt(jan, 0, 5 * 60 + 7),
        end: instantAt(jan, 0, 6 * 60),
      }),
    );
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260103T050700");
  });

  it("renders midnight-to-midnight timed events", () => {
    const out = toICS(event({ startMin: 0, endMin: 1440 }));
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260209T000000");
    // Hour 24 is not a legal `time` value: 1440 is midnight the next day,
    // and now it is one — the instant already says so.
    expect(field(out, "DTEND:")).toBe("DTEND:20260210T000000");
    expect(out).not.toContain("T240000");
  });

  it("exports a cross-midnight event's REAL end, not the clamped placement", () => {
    // The placement stops at 24:00 because the grid draws one column; the
    // store event does not, and the export follows the store.
    const e = event({ col: 0, startMin: 23 * 60, endMin: 1440 });
    const src = { ...e.source, end: instantAt(WEEK, 0, 1440 + 90) };
    const out = toICS({ ...e, source: src });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260209T230000");
    expect(field(out, "DTEND:")).toBe("DTEND:20260210T013000");
  });

  it("rolls a midnight end over a month boundary", () => {
    const jan = resolveView("day", 1, new Date(2026, 0, 31));
    const out = toICS(
      event({
        start: instantAt(jan, 0, 23 * 60),
        end: instantAt(jan, 0, 1440),
      }),
    );
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260131T230000");
    expect(field(out, "DTEND:")).toBe("DTEND:20260201T000000");
  });

  it("passes the stored exclusive DTEND straight through for all-day events", () => {
    // `CalEvent.end` is already exclusive, so a one-day event on Thu 12th
    // stores "2026-02-13" and DTEND is that value verbatim.
    const out = toICS(
      event({ allDay: true, start: "2026-02-12", end: "2026-02-13" }),
    );
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260212");
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260213");
    expect(out).not.toMatch(/DTSTART:\d{8}T/);
  });

  it("spans multi-day all-day events", () => {
    // Thu–Sat inclusive is an exclusive end on Sunday.
    const out = toICS(
      event({ allDay: true, start: "2026-02-12", end: "2026-02-15" }),
    );
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260212");
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260215");
  });

  it("rolls the exclusive all-day DTEND over a month boundary", () => {
    const out = toICS(
      event({ allDay: true, start: "2026-01-31", end: "2026-02-01" }),
    );
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260201");
  });

  it("repairs a backwards or equal all-day end to one day", () => {
    for (const end of ["2026-02-10", "2026-02-13"]) {
      const out = toICS(event({ allDay: true, start: "2026-02-13", end }));
      expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260213");
      expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260214");
    }
  });

  it("escapes RFC 5545 TEXT specials in SUMMARY and DESCRIPTION", () => {
    const out = toICS(
      event({
        title: "Lunch; with Sam, maybe",
        description: "line one\nline two\\end",
      }),
    );
    expect(field(out, "SUMMARY:")).toBe("SUMMARY:Lunch\\; with Sam\\, maybe");
    expect(field(out, "DESCRIPTION:")).toBe(
      "DESCRIPTION:line one\\nline two\\\\end",
    );
    // The escaped newline must not become a real line break.
    expect(lines(out).length).toBe(13); // 12 content lines + trailing CRLF
  });

  it("escapes CRLF newlines in descriptions too", () => {
    const out = toICS(event({ description: "a\r\nb" }));
    expect(field(out, "DESCRIPTION:")).toBe("DESCRIPTION:a\\nb");
  });

  it("omits DESCRIPTION when there is none and falls back to Untitled", () => {
    const out = toICS(event({ title: "" }));
    expect(field(out, "SUMMARY:")).toBe("SUMMARY:Untitled");
    expect(out).not.toContain("DESCRIPTION");
  });

  it("exports an event the current view can't show at all", () => {
    // The old API took a column, so an event outside the rendered range
    // exported as whatever `days[column]` fell back to — usually the wrong
    // date. An instant has no such notion of "on screen".
    const far = resolveView("day", 1, new Date(2027, 5, 1));
    const out = toICS(
      event({
        start: instantAt(far, 0, 9 * 60),
        end: instantAt(far, 0, 10 * 60),
      }),
    );
    expect(field(out, "DTSTART:")).toBe("DTSTART:20270601T090000");
    expect(field(out, "DTEND:")).toBe("DTEND:20270601T100000");
  });

  it("falls back to now rather than emitting NaN for an unparseable instant", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 11, 13, 45, 9));
    const out = toICS(event({ start: "not a date", end: "also not" }));
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260211T134509");
    expect(out).not.toContain("NaN");
  });

  it("emits a well-formed UTC DTSTAMP with the real clock time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 1, 11, 13, 45, 9)));
    const out = toICS(event());
    expect(field(out, "DTSTAMP:")).toBe("DTSTAMP:20260211T134509Z");
  });
});

describe("dates come off the store event, not the placement", () => {
  it("is right in a Sunday-start week, where column 0 is not Monday", () => {
    // The bug the old `column` option existed to work around: a Monday
    // event sits in column 1 of a Sunday-first week. Nothing has to know.
    const sundayWeek = resolveView("week", 0, new Date(2026, 1, 11));
    expect(sundayWeek.days[1].getDate()).toBe(9); // Mon 9th
    const e = event({ col: 1, start: instantAt(sundayWeek, 1, 9 * 60) });
    expect(field(toICS(e), "DTSTART:")).toBe("DTSTART:20260209T090000");
  });

  it("is right in an n-day view whose first column is not Monday", () => {
    const view = resolveView(3, 1, new Date(2026, 1, 11)); // Wed/Thu/Fri
    const e = event({ col: 2, start: instantAt(view, 2, 9 * 60) });
    expect(field(toICS(e), "DTSTART:")).toBe("DTSTART:20260213T090000"); // Fri
  });

  it("ignores the placement's own dayIndex entirely", () => {
    const e = event({ col: 4, startMin: 9 * 60 });
    // hand it a placement that lies about its column
    const out = toICS({ ...e, dayIndex: 0, endDayIndex: 0 });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260213T090000"); // Fri 13th
  });
});

describe("line folding (RFC 5545 §3.1)", () => {
  const contentLines = (ics: string) =>
    lines(ics).filter((l) => l.length > 0);

  it("leaves short lines alone", () => {
    const out = toICS(event());
    expect(out).not.toContain("\r\n ");
    expect(contentLines(out)).toHaveLength(11); // no DESCRIPTION on this event
  });

  it("folds a long SUMMARY and every physical line stays ≤ 75 octets", () => {
    const title = "Quarterly planning review with the whole platform team ".repeat(4);
    const out = toICS(event({ title }));
    expect(out).toContain("\r\n ");
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
  });

  it("unfolds back to the original escaped content", () => {
    const description = "a".repeat(200);
    const out = toICS(event({ description }));
    expect(field(out, "DESCRIPTION:")).toBe(`DESCRIPTION:${description}`);
  });

  it("starts every continuation with exactly one space", () => {
    const out = toICS(event({ title: "x".repeat(300) }));
    const l = contentLines(out);
    const continuations = l.filter((s) => s.startsWith(" "));
    expect(continuations.length).toBeGreaterThan(3);
    for (const c of continuations) expect(c.startsWith("  ")).toBe(false);
  });

  it("folds on octets, not characters, and never splits a multi-byte char", () => {
    // 4-byte code points: 75 octets is well under 75 characters.
    const title = "🎉".repeat(60);
    const out = toICS(event({ title }));
    for (const l of contentLines(out)) {
      expect(octets(l)).toBeLessThanOrEqual(75);
      expect(l).not.toContain("�");
    }
    expect(field(out, "SUMMARY:")).toBe(`SUMMARY:${title}`);
  });

  it("keeps 3-byte characters intact too", () => {
    const description = "日本語のカレンダーの説明文です。".repeat(8);
    const out = toICS(event({ description }));
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
    // Escaped "。" is not special, so unfolding restores the source text.
    expect(field(out, "DESCRIPTION:")).toBe(`DESCRIPTION:${description}`);
  });

  it("never splits an escape sequence across the fold", () => {
    // Dense commas: a naive octet fold lands between "\" and "," constantly.
    const description = "a,".repeat(120);
    const out = toICS(event({ description }));
    for (const l of contentLines(out)) {
      // No physical line may end on a lone backslash…
      expect(/(^|[^\\])(\\\\)*\\$/.test(l)).toBe(false);
      expect(octets(l)).toBeLessThanOrEqual(75);
    }
    expect(field(out, "DESCRIPTION:")).toBe(
      `DESCRIPTION:${"a\\,".repeat(120)}`,
    );
  });

  it("keeps escaped newlines and backslashes whole across folds", () => {
    const description = Array.from({ length: 30 }, (_, i) => `l${i}\\`).join("\n");
    const out = toICS(event({ description }));
    for (const l of contentLines(out)) {
      expect(/(^|[^\\])(\\\\)*\\$/.test(l)).toBe(false);
      expect(octets(l)).toBeLessThanOrEqual(75);
    }
    const round = field(out, "DESCRIPTION:")!.slice("DESCRIPTION:".length);
    expect(round).toBe(
      description.replace(/\\/g, "\\\\").replace(/\n/g, "\\n"),
    );
  });

  it("folds the UID line when the id is enormous", () => {
    const out = toICS(event({ id: "z".repeat(120) }));
    expect(field(out, "UID:")).toBe(`UID:${"z".repeat(120)}@kloq`);
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
  });

  it("still ends the whole payload with a single CRLF", () => {
    const out = toICS(event({ title: "y".repeat(400) }));
    expect(out.endsWith("\r\n")).toBe(true);
    expect(out.endsWith("\r\n\r\n")).toBe(false);
    expect(out).not.toMatch(/[^\r]\n/);
  });
});

describe("foldLine", () => {
  it("returns a line of exactly 75 octets untouched", () => {
    const line = "S".repeat(75);
    expect(foldLine(line)).toBe(line);
  });

  it("folds at 76 octets", () => {
    const line = "S".repeat(76);
    const folded = foldLine(line);
    expect(folded).toBe(`${"S".repeat(75)}\r\n S`);
  });

  it("gives continuations 74 content octets (space + 74 = 75)", () => {
    const folded = foldLine("S".repeat(300));
    const parts = folded.split("\r\n");
    expect(parts[0]).toHaveLength(75);
    for (const p of parts.slice(1)) {
      expect(p.startsWith(" ")).toBe(true);
      expect(octets(p)).toBeLessThanOrEqual(75);
    }
    expect(parts.join("").replace(/ /g, "")).toBe("S".repeat(300));
  });

  it("backs off rather than splitting an escape pair at the boundary", () => {
    // Put a "\," so that a blind 75-octet cut would fall between the two.
    const line = `${"S".repeat(74)}\\,${"S".repeat(40)}`;
    const parts = foldLine(line).split("\r\n");
    expect(parts[0]).toBe("S".repeat(74)); // 74, not 75 — the pair moved down
    expect(parts[1]!.startsWith(" \\,")).toBe(true);
  });
});

describe("toICS — the rest of the model", () => {
  const rich = (over: Record<string, unknown> = {}) =>
    event({
      id: "rich",
      title: "Design review",
      location: "Room 4, Blackfriars",
      meetingUrl: "https://meet.example.com/abc-defg",
      rrule: "FREQ=WEEKLY;BYDAY=MO",
      organizer: "jules@example.com",
      attendees: [
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
        { email: "dana@example.com", name: "Ito, Dana", status: "declined" },
        { email: "notes@example.com", optional: true },
      ],
      ...over,
    });

  it("emits LOCATION, URL and RRULE", () => {
    const ics = toICS(rich());
    expect(ics).toContain("LOCATION:Room 4\\, Blackfriars");
    expect(unfold(ics)).toContain("URL:https://meet.example.com/abc-defg");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO");
  });

  it("does not double the RRULE prefix if the value carries one", () => {
    const ics = toICS(rich({ rrule: "RRULE:FREQ=DAILY" }));
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).not.toContain("RRULE:RRULE:");
  });

  it("marks free time TRANSPARENT and stays silent for the default", () => {
    // OPAQUE is the RFC default — emitting it on every event is noise
    expect(toICS(rich())).not.toContain("TRANSP:");
    expect(toICS(rich({ busy: false }))).toContain("TRANSP:TRANSPARENT");
  });

  it("emits one ATTENDEE line each, with role and status", () => {
    const ics = unfold(toICS(rich()));
    expect(ics).toContain("ORGANIZER:mailto:jules@example.com");
    expect(ics).toContain(
      "ATTENDEE;CN=Ryan Patel;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=TRUE:mailto:ryan@example.com",
    );
    expect(ics).toContain('CN="Ito, Dana"');
    expect(ics).toContain("PARTSTAT=DECLINED");
    expect(ics).toContain("ROLE=OPT-PARTICIPANT;PARTSTAT=NEEDS-ACTION");
  });

  it("omits what the event doesn't carry", () => {
    const bare = toICS(event({ id: "bare", title: "Standup" }));
    for (const f of ["LOCATION:", "URL:", "RRULE:", "ATTENDEE", "ORGANIZER"])
      expect(bare).not.toContain(f);
  });
});
