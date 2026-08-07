/**
 * Minimal, correct iCalendar export for a single event.
 *
 * `CalEvent.dayIndex` is *canonical* (0 = Monday) while a view's `days` array
 * is indexed by *visible column* — in a `weekStartsOn: 0` week or an n-day
 * view those are different spaces. So `toICS` never guesses: the caller hands
 * in both the column dates and the column the event occupies
 * (`view.columnOf(event.dayIndex)` for a canonical event, or `event.dayIndex`
 * for one already projected into column space).
 *
 * All-day events use date-only values with the exclusive DTEND the spec
 * requires. Output is CRLF-joined, text-escaped, and folded per RFC 5545.
 */

import type { CalEvent } from "./calendar-types";

const pad = (n: number) => String(n).padStart(2, "0");

const MINUTES_PER_DAY = 1440;

const dateStamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

const addDays = (d: Date, n: number) => {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
};

/**
 * Floating local time — calendar-grid semantics, no TZ conversion.
 *
 * Minutes outside 0–1439 roll the date: an event ending at `endMin: 1440`
 * is midnight on the *following* day, because hour 24 is not a legal value
 * in the RFC 5545 `time` production.
 */
const dateTimeStamp = (d: Date, minutes: number) => {
  const dayShift = Math.floor(minutes / MINUTES_PER_DAY);
  const min = minutes - dayShift * MINUTES_PER_DAY;
  const day = dayShift === 0 ? d : addDays(d, dayShift);
  return `${dateStamp(day)}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
};

/** DTSTAMP must be UTC per RFC 5545 §3.8.7.2, unlike the floating DTSTART. */
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
  `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

/** RFC 5545 TEXT escaping: backslash, semicolon, comma, newline. */
const escapeText = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

/** Max octets on a single content line, including the continuation space. */
const MAX_OCTETS = 75;

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/**
 * RFC 5545 §3.1 content-line folding.
 *
 * A content line is limited to 75 *octets* (not characters); longer lines are
 * split with CRLF + a single leading space, which unfolders strip back out.
 * We measure UTF-8 byte length and only ever break between "atoms" — a whole
 * code point, or a backslash escape pair kept glued together — so a multi-byte
 * character is never cut in half and `\,` / `\n` / `\\` never lose their
 * backslash to the previous line.
 */
export function foldLine(line: string): string {
  if (octets(line) <= MAX_OCTETS) return line;

  // Split into atoms. Every backslash in escaped output starts an escape pair,
  // so it always travels with the character it escapes.
  const cps = Array.from(line);
  const atoms: string[] = [];
  for (let i = 0; i < cps.length; i++) {
    if (cps[i] === "\\" && i + 1 < cps.length) atoms.push(cps[i] + cps[++i]);
    else atoms.push(cps[i]!);
  }

  const chunks: string[] = [];
  let cur = "";
  let curOctets = 0;
  // The first line gets all 75; continuations spend one octet on the space.
  let limit = MAX_OCTETS;
  for (const atom of atoms) {
    const size = octets(atom);
    if (cur !== "" && curOctets + size > limit) {
      chunks.push(cur);
      cur = "";
      curOctets = 0;
      limit = MAX_OCTETS - 1;
    }
    cur += atom;
    curOctets += size;
  }
  if (cur !== "") chunks.push(cur);
  return chunks.join("\r\n ");
}

export interface ToICSOptions {
  /** real date per visible column, in render order */
  days: Date[];
  /**
   * Column the event starts in. `CalEvent.dayIndex` is canonical (0 = Monday)
   * and `days` is column-indexed, so the caller resolves the mapping:
   * `view.columnOf(event.dayIndex)`, or `event.dayIndex` when the event has
   * already been projected into column space.
   */
  column: number;
  /** inclusive last column of an all-day span; defaults to `column` */
  endColumn?: number;
  /** PRODID owner; cosmetic */
  prodId?: string;
}

export function toICS(
  event: CalEvent,
  { days, column, endColumn, prodId }: ToICSOptions,
): string {
  const start = days[column] ?? days[0] ?? new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${prodId ?? "chrono"}//EN`,
    "BEGIN:VEVENT",
    `UID:${event.id}@chrono`,
    `DTSTAMP:${utcStamp(new Date())}`,
  ];

  if (event.allDay) {
    // DTEND is exclusive for date-only events: last day + 1
    const endIdx = Math.max(column, endColumn ?? column);
    const end = addDays(days[endIdx] ?? start, 1);
    lines.push(
      `DTSTART;VALUE=DATE:${dateStamp(start)}`,
      `DTEND;VALUE=DATE:${dateStamp(end)}`,
    );
  } else {
    lines.push(
      `DTSTART:${dateTimeStamp(start, event.startMin)}`,
      `DTEND:${dateTimeStamp(start, event.endMin)}`,
    );
  }

  lines.push(`SUMMARY:${escapeText(event.title || "Untitled")}`);
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Browser download helper for a single event. */
export function downloadICS(event: CalEvent, opts: ToICSOptions): void {
  const blob = new Blob([toICS(event, opts)], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(event.title || "event").replace(/[^\w-]+/g, "-").toLowerCase()}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
