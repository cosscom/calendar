/**
 * `CalEvent` ⇄ `EventRow`. Shared by the client (before a mutation leaves)
 * and the server (seeding, the REST read used by the e2e/bench harness).
 *
 * kloq's model uses *absence* for "unset"; Postgres uses NULL. The patch
 * conversion therefore turns an explicit `undefined` in a `CalEventPatch`
 * into `null`, so "clear the description" survives JSON serialisation.
 */
import type { CalEvent, CalEventPatch } from "kloq";
import type { EventRow } from "./schema";
import type { EventRowInput, EventRowPatch } from "./rows";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch ms; date-only resolves to local midnight, mirroring kloq's `parseInstant`. */
export function instantMs(s: string): number {
  const m = DATE_ONLY.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(s);
}

/** Optional kloq fields whose row column is nullable, in a fixed order. */
const OPTIONAL_KEYS = [
  "description",
  "color",
  "location",
  "meetingUrl",
  "attendees",
  "organizer",
  "reminders",
  "busy",
  "readOnly",
  "calendarId",
  "rrule",
  "exdates",
  "recurrenceId",
  "timeZone",
] as const;
type OptionalKey = (typeof OPTIONAL_KEYS)[number];

export type { EventRowInput, EventRowPatch } from "./rows";

export function eventToRow(e: CalEvent): EventRowInput {
  const row: Record<string, unknown> = {
    id: e.id,
    title: e.title,
    allDay: e.allDay === true,
    start: e.start,
    end: e.end,
    startMs: instantMs(e.start),
    endMs: instantMs(e.end),
  };
  for (const k of OPTIONAL_KEYS) row[k] = (e as unknown as Record<string, unknown>)[k] ?? null;
  return row as unknown as EventRowInput;
}

export function rowToEvent(r: EventRow): CalEvent {
  const e: Record<string, unknown> = {
    id: r.id,
    title: r.title,
    start: r.start,
    end: r.end,
  };
  if (r.allDay) e.allDay = true;
  for (const k of OPTIONAL_KEYS) {
    const v = r[k as OptionalKey];
    if (v !== null && v !== undefined) e[k] = v;
  }
  return e as unknown as CalEvent;
}

/**
 * Only the keys present on the patch travel. `start`/`end` carry their ms
 * twins; `allDay` is coerced to a boolean because the column is NOT NULL.
 */
export function patchToRow(id: string, patch: CalEventPatch): EventRowPatch {
  const row: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(patch)) {
    if (k === "allDay") row.allDay = v === true;
    else if (k === "start" || k === "end") {
      if (typeof v !== "string") continue;
      row[k] = v;
      row[`${k}Ms`] = instantMs(v);
    } else row[k] = v ?? null;
  }
  return row as unknown as EventRowPatch;
}
