/**
 * iCalendar export for a single event. Dates are read off `event.source`, never the placement;
 * times are emitted as floating local time. CRLF-joined, escaped and folded per RFC 5545.
 */

import {
  addDays,
  isBusy,
  parseInstant,
  type AttendeeStatus,
  type PlacedEvent,
} from "./calendar-types";
import { attendeeStatus } from "./attendees";
import { pad2 } from "./date-math";
import { eventTitle } from "./event-text";

const dateStamp = (d: Date) =>
  `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;

/** Floating local time — no Z, no TZID. */
const dateTimeStamp = (d: Date) =>
  `${dateStamp(d)}T${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

const at = (instant: string, fallback: Date): Date => {
  const ms = parseInstant(instant);
  return Number.isNaN(ms) ? fallback : new Date(ms);
};

/** DTSTAMP must be UTC (RFC 5545 §3.8.7.2). */
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
  `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;

const escapeText = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

const MAX_OCTETS = 75;

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/** RFC 5545 §3.1 folding at 75 octets, breaking only between code points or escape pairs. */
export function foldLine(line: string): string {
  if (octets(line) <= MAX_OCTETS) return line;

  const cps = Array.from(line);
  const atoms: string[] = [];
  for (let i = 0; i < cps.length; i++) {
    if (cps[i] === "\\" && i + 1 < cps.length) atoms.push(cps[i] + cps[++i]);
    else atoms.push(cps[i]!);
  }

  const chunks: string[] = [];
  let cur = "";
  let curOctets = 0;
  // continuations spend one octet on the leading space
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
  prodId?: string;
}

// RFC 5545 §3.1: quote on `,;:`; an embedded double quote has no escape, so it is dropped
const quoteParam = (v: string) =>
  /[,;:]/.test(v) ? `"${v.replace(/"/g, "")}"` : v.replace(/"/g, "");

const PARTSTAT: Record<AttendeeStatus, string> = {
  accepted: "ACCEPTED",
  declined: "DECLINED",
  tentative: "TENTATIVE",
  pending: "NEEDS-ACTION",
};

export function toICS(
  event: PlacedEvent,
  { prodId }: ToICSOptions = {},
): string {
  const src = event.source;
  const now = new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${prodId ?? "kloq"}//EN`,
    "BEGIN:VEVENT",
    `UID:${event.id}@kloq`,
    `DTSTAMP:${utcStamp(now)}`,
  ];

  const start = at(src.start, now);
  if (src.allDay) {
    // `CalEvent.end` is already the exclusive end DTEND wants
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

  lines.push(`SUMMARY:${escapeText(eventTitle(event))}`);
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);

  /* The rest of the model. `lib/ics-import` already reads every one of these,
     so omitting them here made export→import lossy in one direction only —
     you could bring a calendar in richer than you could take it out. */
  if (src.location) lines.push(`LOCATION:${escapeText(src.location)}`);
  if (src.meetingUrl) lines.push(`URL:${escapeText(src.meetingUrl)}`);
  if (src.rrule) lines.push(`RRULE:${src.rrule.replace(/^RRULE:/i, "")}`);
  // OPAQUE is the RFC default
  if (!isBusy(src)) lines.push("TRANSP:TRANSPARENT");
  if (src.organizer)
    lines.push(`ORGANIZER:mailto:${src.organizer}`);
  for (const a of src.attendees ?? []) {
    const params = [
      a.name ? `CN=${quoteParam(a.name)}` : null,
      `ROLE=${a.optional ? "OPT-PARTICIPANT" : "REQ-PARTICIPANT"}`,
      `PARTSTAT=${PARTSTAT[attendeeStatus(a)]}`,
      "RSVP=TRUE",
    ].filter(Boolean);
    lines.push(`ATTENDEE;${params.join(";")}:mailto:${a.email}`);
  }

  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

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
