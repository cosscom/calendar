/**
 * Minimal, correct iCalendar export for a single event.
 *
 * `CalEvent` lives in day-index space; callers hand in the view's real
 * `days` array (one Date per visible column, as rendered) so the exported
 * DTSTART/DTEND are actual dates. All-day events use date-only values with
 * the exclusive DTEND the spec requires. Output is CRLF-joined and
 * text-escaped per RFC 5545.
 */

import type { CalEvent } from "./calendar-types";
import { eventEndDay } from "./calendar-types";

const pad = (n: number) => String(n).padStart(2, "0");

const dateStamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

/** Floating local time — calendar-grid semantics, no TZ conversion. */
const dateTimeStamp = (d: Date, minutes: number) =>
  `${dateStamp(d)}T${pad(Math.floor(minutes / 60))}${pad(minutes % 60)}00`;

/** RFC 5545 TEXT escaping: backslash, semicolon, comma, newline. */
const escapeText = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

export interface ToICSOptions {
  /** real date per visible column — index with the event's dayIndex */
  days: Date[];
  /** PRODID owner; cosmetic */
  prodId?: string;
}

export function toICS(event: CalEvent, { days, prodId }: ToICSOptions): string {
  const start = days[event.dayIndex] ?? days[0] ?? new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${prodId ?? "chrono"}//EN`,
    "BEGIN:VEVENT",
    `UID:${event.id}@chrono`,
    `DTSTAMP:${dateTimeStamp(new Date(), 0).slice(0, 8)}T000000`,
  ];

  if (event.allDay) {
    // DTEND is exclusive for date-only events: last day + 1
    const endIdx = eventEndDay(event);
    const end = new Date(days[endIdx] ?? start);
    end.setDate(end.getDate() + 1);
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
  return lines.join("\r\n") + "\r\n";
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
