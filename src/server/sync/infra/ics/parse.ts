/**
 * A small RFC 5545 reader for feed syncing — VEVENTs only, tolerant of the
 * real-world feeds Google/Outlook/TeamSnap publish. Recurring masters are
 * skipped for now (no expansion engine server-side); date-only DTEND is
 * already exclusive, matching our convention.
 */

import type { ExternalEvent } from "../../domain";

interface Property {
  readonly name: string;
  readonly params: Record<string, string>;
  readonly value: string;
}

/** Unfold CRLF+space continuations, then split into properties. */
function propertiesOf(block: string): Property[] {
  const unfolded = block.replace(/\r?\n[ \t]/g, "");
  const props: Property[] = [];
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = splitTopLevel(line);
    if (colon === -1) continue;
    const [head, value] = [line.slice(0, colon), line.slice(colon + 1)];
    const [name, ...paramParts] = head.split(";");
    const params: Record<string, string> = {};
    for (const part of paramParts) {
      const eq = part.indexOf("=");
      if (eq > 0) {
        params[part.slice(0, eq).toUpperCase()] = part
          .slice(eq + 1)
          .replace(/^"|"$/g, "");
      }
    }
    props.push({ name: name.toUpperCase(), params, value });
  }
  return props;
}

/** The first colon outside a quoted parameter value. */
function splitTopLevel(line: string): number {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ":" && !quoted) return i;
  }
  return -1;
}

const unescapeText = (value: string): string =>
  value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");

/**
 * `20260807T090000` in `timeZone` → an offset-qualified instant. The offset
 * is derived with `Intl` in two passes, because the offset at the UTC guess
 * can differ from the offset at the actual local time across a DST edge.
 */
function zonedInstant(compact: string, timeZone: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(compact);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const wall = `${y}-${mo}-${d}T${h}:${mi}:${s}`;

  let guess = Date.parse(`${wall}Z`);
  for (let i = 0; i < 2; i++) {
    const offsetMin = offsetAt(new Date(guess), timeZone);
    if (offsetMin === null) return null;
    guess = Date.parse(`${wall}Z`) - offsetMin * 60_000;
    const sign = offsetMin < 0 ? "-" : "+";
    const abs = Math.abs(offsetMin);
    const suffix =
      offsetMin === 0
        ? "Z"
        : `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    if (i === 1 || offsetAt(new Date(guess), timeZone) === offsetMin) {
      return `${wall}${suffix}`;
    }
  }
  return null;
}

function offsetAt(at: Date, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    }).formatToParts(at);
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (name === "GMT") return 0;
    const m = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
    if (!m) return null;
    return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  } catch {
    return null;
  }
}

function whenOf(prop: Property): { value: string; allDay: boolean } | null {
  const v = prop.value.trim();
  if (prop.params.VALUE === "DATE" || /^\d{8}$/.test(v)) {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    return m ? { value: `${m[1]}-${m[2]}-${m[3]}`, allDay: true } : null;
  }
  const utc = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v);
  if (utc) {
    const [, y, mo, d, h, mi, s] = utc;
    return { value: `${y}-${mo}-${d}T${h}:${mi}:${s}Z`, allDay: false };
  }
  if (prop.params.TZID) {
    const instant = zonedInstant(v, prop.params.TZID);
    return instant ? { value: instant, allDay: false } : null;
  }
  // Floating time — read as UTC, the least-wrong option without a zone.
  const floating = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(v);
  if (floating) {
    const [, y, mo, d, h, mi, s] = floating;
    return { value: `${y}-${mo}-${d}T${h}:${mi}:${s}Z`, allDay: false };
  }
  return null;
}

/** Exclusive end one day after a date-only start — for DTEND-less all-day events. */
function dayAfter(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export interface ParsedFeed {
  readonly name: string | null;
  readonly events: ExternalEvent[];
  /** VEVENTs skipped because they recur or carry no usable times. */
  readonly skipped: number;
}

export function parseIcsFeed(text: string): ParsedFeed {
  const calendarProps = propertiesOf(
    text.split(/BEGIN:VEVENT/i)[0] ?? "",
  );
  const name =
    calendarProps.find((p) => p.name === "X-WR-CALNAME")?.value.trim() || null;

  const events: ExternalEvent[] = [];
  let skipped = 0;

  const blocks = text.split(/BEGIN:VEVENT\r?\n/i).slice(1);
  for (const rawBlock of blocks) {
    const block = rawBlock.split(/END:VEVENT/i)[0] ?? "";
    const props = propertiesOf(block);
    const get = (n: string) => props.find((p) => p.name === n);

    if (get("RRULE") || get("RDATE")) {
      skipped++;
      continue;
    }
    const status = get("STATUS")?.value.trim().toUpperCase();
    if (status === "CANCELLED") continue;

    const uid = get("UID")?.value.trim();
    const startProp = get("DTSTART");
    if (!uid || !startProp) {
      skipped++;
      continue;
    }
    const start = whenOf(startProp);
    if (!start) {
      skipped++;
      continue;
    }

    const endProp = get("DTEND");
    const end = endProp ? whenOf(endProp) : null;
    // RECURRENCE-ID marks an override of a (skipped) series — keep it as a
    // standalone event; it's real and it's timed.
    const recurrenceId = get("RECURRENCE-ID") ? `@${get("RECURRENCE-ID")!.value}` : "";

    let when: ExternalEvent["when"];
    if (start.allDay) {
      when = {
        allDay: true,
        start: start.value,
        end: end?.allDay ? end.value : dayAfter(start.value),
      };
    } else if (end && !end.allDay) {
      when = { allDay: false, start: start.value, end: end.value };
    } else {
      // No usable end: give it an hour, which is what most agents render.
      const startMs = Date.parse(start.value);
      when = {
        allDay: false,
        start: start.value,
        end: new Date(startMs + 60 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"),
      };
    }

    events.push({
      externalId: `${uid}${recurrenceId}`,
      etag: get("LAST-MODIFIED")?.value ?? get("DTSTAMP")?.value ?? null,
      title: unescapeText(get("SUMMARY")?.value ?? "").trim() || "(No title)",
      description: get("DESCRIPTION")
        ? unescapeText(get("DESCRIPTION")!.value)
        : null,
      location: get("LOCATION") ? unescapeText(get("LOCATION")!.value) : null,
      when,
      updatedAt: null,
    });
  }

  return { name, events, skipped };
}
