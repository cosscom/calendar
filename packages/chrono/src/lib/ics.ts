/**
 * Minimal, correct iCalendar export for a single event.
 *
 * Takes a `PlacedEvent` because that is what every caller (panel, context
 * menu) is holding — but it reads the DATES off `event.source`, the store
 * event, which carries real instants. A placement is clamped to the visible
 * view; the export must not be. So an event that runs past midnight exports
 * its true end even though the grid drew it stopping at 24:00, and no caller
 * has to map a day index to a date any more.
 *
 * Times are emitted as FLOATING local time — the exporting machine's wall
 * clock, which is the clock the grid is drawn in. (`CalEvent.timeZone` is
 * reserved and not yet honoured; when it is, this is where `TZID` lands.)
 *
 * All-day events use date-only values with the exclusive DTEND the spec
 * requires — which is exactly how `CalEvent` already stores them, so the
 * value passes straight through. Output is CRLF-joined, text-escaped, and
 * folded per RFC 5545.
 */

import { addDays, parseInstant, type PlacedEvent } from "./calendar-types";

const pad = (n: number) => String(n).padStart(2, "0");

const dateStamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

/** Floating local time — no Z, no TZID. Hour 24 can never appear: it's a Date. */
const dateTimeStamp = (d: Date) =>
  `${dateStamp(d)}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/** Parse an instant, falling back rather than emitting `NaN` into the file. */
const at = (instant: string, fallback: Date): Date => {
  const ms = parseInstant(instant);
  return Number.isNaN(ms) ? fallback : new Date(ms);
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
  /** PRODID owner; cosmetic */
  prodId?: string;
}

export function toICS(
  event: PlacedEvent,
  { prodId }: ToICSOptions = {},
): string {
  const src = event.source;
  const now = new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${prodId ?? "chrono"}//EN`,
    "BEGIN:VEVENT",
    `UID:${event.id}@chrono`,
    `DTSTAMP:${utcStamp(now)}`,
  ];

  const start = at(src.start, now);
  if (src.allDay) {
    // `CalEvent.end` is already the exclusive date-only end DTEND wants; a
    // backwards or missing one still has to cover at least the start day
    const stored = at(src.end, addDays(start, 1));
    const end = stored.getTime() > start.getTime() ? stored : addDays(start, 1);
    lines.push(
      `DTSTART;VALUE=DATE:${dateStamp(start)}`,
      `DTEND;VALUE=DATE:${dateStamp(end)}`,
    );
  } else {
    lines.push(
      `DTSTART:${dateTimeStamp(start)}`,
      `DTEND:${dateTimeStamp(at(src.end, start))}`,
    );
  }

  lines.push(`SUMMARY:${escapeText(event.title || "Untitled")}`);
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Browser download helper for a single event. */
export function downloadICS(event: PlacedEvent, opts: ToICSOptions = {}): void {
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
