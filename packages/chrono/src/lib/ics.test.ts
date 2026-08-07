import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalEvent, PlacedEvent } from "./calendar-types";
import { resolveView } from "./calendar-types";
import { foldLine, toICS } from "./ics";

/** Mon 9 Feb 2026 → Sun 15 Feb 2026, in local time (what `toICS` reads). */
const WEEK = Array.from({ length: 7 }, (_, i) => new Date(2026, 1, 9 + i));

/**
 * A placed event — what `toICS` consumes. `dayIndex` here is a visible
 * column; the `column` option is still passed explicitly by every test, so
 * the canonical → column cases below stay expressible.
 */
const event = (patch: Partial<PlacedEvent> = {}): PlacedEvent => {
  const base = {
    id: "ev-1",
    title: "Standup",
    startMin: 9 * 60,
    endMin: 9 * 60 + 30,
    dayIndex: 0,
    color: "blue" as const,
    allDay: false,
    ...patch,
  };
  const source: CalEvent = {
    id: base.id,
    title: base.title,
    description: base.description,
    startMin: base.startMin,
    endMin: base.endMin,
    dayIndex: base.dayIndex,
    endDayIndex: base.endDayIndex,
    allDay: base.allDay,
    color: base.color,
  };
  return {
    endDayIndex: base.dayIndex,
    segment: { i: 0, n: 1 },
    ...base,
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
    const out = toICS(event(), { days: WEEK, column: 0 });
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
    const out = toICS(event({ id: "abc" }), { days: WEEK, column: 0 });
    expect(field(out, "UID:")).toBe("UID:abc@chrono");
    expect(field(out, "PRODID:")).toBe("PRODID:-//chrono//EN");
    expect(
      field(toICS(event(), { days: WEEK, column: 0, prodId: "acme" }), "PRODID:"),
    ).toBe("PRODID:-//acme//EN");
  });

  it("writes floating local DTSTART/DTEND from the column's real date", () => {
    const out = toICS(
      event({ dayIndex: 2, startMin: 9 * 60 + 5, endMin: 17 * 60 }),
      { days: WEEK, column: 2 },
    );
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260211T090500");
    expect(field(out, "DTEND:")).toBe("DTEND:20260211T170000");
    // Floating time: no Z suffix, no TZID.
    expect(out).not.toMatch(/DTSTART[^\r]*Z/);
    expect(out).not.toContain("TZID");
  });

  it("zero-pads every component of the timestamp", () => {
    const out = toICS(
      event({ dayIndex: 0, startMin: 5 * 60 + 7, endMin: 6 * 60 }),
      { days: [new Date(2026, 0, 3)], column: 0 },
    );
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260103T050700");
  });

  it("renders midnight-to-midnight timed events", () => {
    const out = toICS(event({ startMin: 0, endMin: 1440 }), {
      days: WEEK,
      column: 0,
    });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260209T000000");
    // Hour 24 is not a legal `time` value: 1440 is midnight the next day.
    expect(field(out, "DTEND:")).toBe("DTEND:20260210T000000");
    expect(out).not.toContain("T240000");
  });

  it("rolls a midnight end over a month boundary", () => {
    const out = toICS(event({ startMin: 23 * 60, endMin: 1440 }), {
      days: [new Date(2026, 0, 31)],
      column: 0,
    });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260131T230000");
    expect(field(out, "DTEND:")).toBe("DTEND:20260201T000000");
  });

  it("writes all-day events as DATE values with an exclusive DTEND", () => {
    const out = toICS(event({ dayIndex: 3, allDay: true }), {
      days: WEEK,
      column: 3,
    });
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260212");
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260213"); // last day + 1
    expect(out).not.toMatch(/DTSTART:\d{8}T/);
  });

  it("spans multi-day all-day events through endColumn", () => {
    const out = toICS(event({ dayIndex: 3, endDayIndex: 5, allDay: true }), {
      days: WEEK,
      column: 3,
      endColumn: 5,
    });
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260212"); // Thu
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260215"); // Sat + 1
  });

  it("rolls the exclusive all-day DTEND over a month boundary", () => {
    const out = toICS(event({ dayIndex: 0, allDay: true }), {
      days: [new Date(2026, 0, 31)],
      column: 0,
    });
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260201");
  });

  it("ignores a backwards endColumn for all-day events", () => {
    const out = toICS(event({ dayIndex: 4, endDayIndex: 1, allDay: true }), {
      days: WEEK,
      column: 4,
      endColumn: 1,
    });
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260213");
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260214");
  });

  it("escapes RFC 5545 TEXT specials in SUMMARY and DESCRIPTION", () => {
    const out = toICS(
      event({
        title: "Lunch; with Sam, maybe",
        description: "line one\nline two\\end",
      }),
      { days: WEEK, column: 0 },
    );
    expect(field(out, "SUMMARY:")).toBe("SUMMARY:Lunch\\; with Sam\\, maybe");
    expect(field(out, "DESCRIPTION:")).toBe(
      "DESCRIPTION:line one\\nline two\\\\end",
    );
    // The escaped newline must not become a real line break.
    expect(lines(out).length).toBe(13); // 12 content lines + trailing CRLF
  });

  it("escapes CRLF newlines in descriptions too", () => {
    const out = toICS(event({ description: "a\r\nb" }), {
      days: WEEK,
      column: 0,
    });
    expect(field(out, "DESCRIPTION:")).toBe("DESCRIPTION:a\\nb");
  });

  it("omits DESCRIPTION when there is none and falls back to Untitled", () => {
    const out = toICS(event({ title: "" }), { days: WEEK, column: 0 });
    expect(field(out, "SUMMARY:")).toBe("SUMMARY:Untitled");
    expect(out).not.toContain("DESCRIPTION");
  });

  it("falls back to the first column when the column is out of range", () => {
    const out = toICS(event({ dayIndex: 9 }), { days: WEEK, column: 9 });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260209T090000");
  });

  it("falls back to the first column when the day is off-screen (columnOf -1)", () => {
    const view = resolveView("week", 1, new Date(2026, 1, 11));
    const e = event({ dayIndex: 6 });
    // A 3-day view starting Wed doesn't show Sunday at all.
    const narrow = resolveView(3, 1, new Date(2026, 1, 11));
    const out = toICS(e, {
      days: narrow.days,
      column: narrow.columnOf(e.dayIndex),
    });
    expect(narrow.columnOf(e.dayIndex)).toBe(-1);
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260211T090000");
    // sanity: the full week does have the column
    expect(view.columnOf(6)).toBe(6);
  });

  it("emits a well-formed UTC DTSTAMP with the real clock time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 1, 11, 13, 45, 9)));
    const out = toICS(event(), { days: WEEK, column: 0 });
    expect(field(out, "DTSTAMP:")).toBe("DTSTAMP:20260211T134509Z");
  });
});

describe("column mapping", () => {
  // Sun 8 Feb 2026 → Sat 14 Feb 2026 when weeks start on Sunday.
  const sundayWeek = resolveView("week", 0, new Date(2026, 1, 11));

  it("maps a canonical dayIndex through columnOf, not straight into days", () => {
    // Monday (canonical 0) is column 1 in a Sunday-first week.
    expect(sundayWeek.columnOf(0)).toBe(1);
    const e = event({ dayIndex: 0 });
    const out = toICS(e, {
      days: sundayWeek.days,
      column: sundayWeek.columnOf(e.dayIndex),
    });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260209T090000"); // Mon 9th
  });

  it("would have exported the wrong date if days were indexed canonically", () => {
    const e = event({ dayIndex: 0 });
    const naive = toICS(e, { days: sundayWeek.days, column: e.dayIndex });
    expect(field(naive, "DTSTART:")).toBe("DTSTART:20260208T090000"); // Sun 8th
  });

  it("maps an n-day view whose first column is not Monday", () => {
    // 3 days from Wed 11 Feb: Wed/Thu/Fri → canonical 2,3,4.
    const view = resolveView(3, 1, new Date(2026, 1, 11));
    expect(view.canonical).toEqual([2, 3, 4]);
    const e = event({ dayIndex: 4 }); // Friday
    const out = toICS(e, { days: view.days, column: view.columnOf(e.dayIndex) });
    expect(field(out, "DTSTART:")).toBe("DTSTART:20260213T090000");
  });

  it("maps all-day spans through columnOf on both ends", () => {
    const e = event({ dayIndex: 0, endDayIndex: 2, allDay: true });
    const out = toICS(e, {
      days: sundayWeek.days,
      column: sundayWeek.columnOf(e.dayIndex),
      endColumn: sundayWeek.columnOf(e.endDayIndex!),
    });
    expect(field(out, "DTSTART;")).toBe("DTSTART;VALUE=DATE:20260209"); // Mon
    expect(field(out, "DTEND;")).toBe("DTEND;VALUE=DATE:20260212"); // Wed + 1
  });
});

describe("line folding (RFC 5545 §3.1)", () => {
  const contentLines = (ics: string) =>
    lines(ics).filter((l) => l.length > 0);

  it("leaves short lines alone", () => {
    const out = toICS(event(), { days: WEEK, column: 0 });
    expect(out).not.toContain("\r\n ");
    expect(contentLines(out)).toHaveLength(11); // no DESCRIPTION on this event
  });

  it("folds a long SUMMARY and every physical line stays ≤ 75 octets", () => {
    const title = "Quarterly planning review with the whole platform team ".repeat(4);
    const out = toICS(event({ title }), { days: WEEK, column: 0 });
    expect(out).toContain("\r\n ");
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
  });

  it("unfolds back to the original escaped content", () => {
    const description = "a".repeat(200);
    const out = toICS(event({ description }), { days: WEEK, column: 0 });
    expect(field(out, "DESCRIPTION:")).toBe(`DESCRIPTION:${description}`);
  });

  it("starts every continuation with exactly one space", () => {
    const out = toICS(event({ title: "x".repeat(300) }), {
      days: WEEK,
      column: 0,
    });
    const l = contentLines(out);
    const continuations = l.filter((s) => s.startsWith(" "));
    expect(continuations.length).toBeGreaterThan(3);
    for (const c of continuations) expect(c.startsWith("  ")).toBe(false);
  });

  it("folds on octets, not characters, and never splits a multi-byte char", () => {
    // 4-byte code points: 75 octets is well under 75 characters.
    const title = "🎉".repeat(60);
    const out = toICS(event({ title }), { days: WEEK, column: 0 });
    for (const l of contentLines(out)) {
      expect(octets(l)).toBeLessThanOrEqual(75);
      expect(l).not.toContain("�");
    }
    expect(field(out, "SUMMARY:")).toBe(`SUMMARY:${title}`);
  });

  it("keeps 3-byte characters intact too", () => {
    const description = "日本語のカレンダーの説明文です。".repeat(8);
    const out = toICS(event({ description }), { days: WEEK, column: 0 });
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
    // Escaped "。" is not special, so unfolding restores the source text.
    expect(field(out, "DESCRIPTION:")).toBe(`DESCRIPTION:${description}`);
  });

  it("never splits an escape sequence across the fold", () => {
    // Dense commas: a naive octet fold lands between "\" and "," constantly.
    const description = "a,".repeat(120);
    const out = toICS(event({ description }), { days: WEEK, column: 0 });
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
    const out = toICS(event({ description }), { days: WEEK, column: 0 });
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
    const out = toICS(event({ id: "z".repeat(120) }), {
      days: WEEK,
      column: 0,
    });
    expect(field(out, "UID:")).toBe(`UID:${"z".repeat(120)}@chrono`);
    for (const l of contentLines(out)) expect(octets(l)).toBeLessThanOrEqual(75);
  });

  it("still ends the whole payload with a single CRLF", () => {
    const out = toICS(event({ title: "y".repeat(400) }), {
      days: WEEK,
      column: 0,
    });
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
