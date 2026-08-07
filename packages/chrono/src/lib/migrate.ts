/**
 * Persisted-payload versioning.
 *
 * v1 stored a bare `CalEvent[]` where an event was `{ dayIndex, startMin,
 * endMin }` — week-relative. There is no date in that payload, so it cannot
 * be read literally; the only honest reading is "these positions describe
 * *a* week", and the only useful week to hand them to is the one the reader
 * is looking at now. So a v1 payload maps onto the Monday-start week
 * containing the migration date, using the same `resolveView` arithmetic
 * every other date path uses.
 *
 * That is a lossy but deliberate choice: the alternative is discarding a
 * user's events on upgrade, which is worse. It happens exactly once — the
 * result is written back as v2 immediately.
 *
 * v2 wraps the array: `{ v: 2, events }`. Everything here is defensive, on
 * purpose — this is the one code path whose input is a string a user could
 * have edited by hand, and a half-parsed event painting onto the grid is a
 * much worse failure than falling back to the seeds.
 */

import {
  dateOnlyAfter,
  dateOnlyAt,
  instantAt,
  isDateOnly,
  parseInstant,
  resolveView,
  type CalEvent,
} from "./calendar-types";

/** The current persisted payload version. */
export const PAYLOAD_VERSION = 2;

export interface PayloadV2 {
  v: 2;
  events: CalEvent[];
}

const COLORS = ["blue", "violet", "emerald", "amber", "rose"] as const;
type Color = (typeof COLORS)[number];

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

const num = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) ? x : null;

const color = (x: unknown): Color =>
  COLORS.includes(x as Color) ? (x as Color) : "blue";

/** Fields that survive a migration untouched, when they're the right shape. */
function carryOptional(
  raw: Record<string, unknown>,
): Partial<CalEvent> {
  const out: Record<string, unknown> = {};
  for (const k of [
    "description",
    "location",
    "meetingUrl",
    "calendarId",
    "timeZone",
  ]) {
    if (typeof raw[k] === "string") out[k] = raw[k];
  }
  for (const k of ["busy", "readOnly"]) {
    if (typeof raw[k] === "boolean") out[k] = raw[k];
  }
  // attendees are pass-through: `email` is the only field anything indexes on
  if (Array.isArray(raw.attendees)) {
    const kept = raw.attendees.filter(
      (a) => isRecord(a) && typeof a.email === "string",
    );
    if (kept.length) out.attendees = kept;
  }
  return out as Partial<CalEvent>;
}

/* ── v2 validation ─────────────────────────────────────────────────── */

/**
 * Is this a usable v2 event? Identity and the two instants have to be there
 * and parseable; everything else has a sane default.
 */
export function isV2Event(x: unknown): x is CalEvent {
  if (!isRecord(x)) return false;
  if (typeof x.id !== "string" || !x.id) return false;
  if (typeof x.start !== "string" || typeof x.end !== "string") return false;
  if (Number.isNaN(parseInstant(x.start))) return false;
  if (Number.isNaN(parseInstant(x.end))) return false;
  if (x.allDay !== undefined && typeof x.allDay !== "boolean") return false;
  // an all-day event's instants must be calendar days, not moments
  if (x.allDay === true && !(isDateOnly(x.start) && isDateOnly(x.end)))
    return false;
  return true;
}

/** Normalise a validated v2 event — fills in the fields with defaults. */
const normaliseV2 = (e: CalEvent): CalEvent =>
  ({
    ...e,
    title: typeof e.title === "string" ? e.title : "",
    color: color(e.color),
  }) as CalEvent;

/* ── v1 → v2 ───────────────────────────────────────────────────────── */

/**
 * Migrate a v1 payload onto the Monday-start week containing `now`.
 *
 * - a timed event becomes `instantAt(week, dayIndex, startMin/endMin)`
 * - an all-day event becomes a date-only start plus the EXCLUSIVE end
 *   `dateOnlyAfter(week, endDayIndex ?? dayIndex)` — v1's `endDayIndex` was
 *   inclusive, so this is the one place the `+1` enters a migrated payload
 * - anything that isn't recognisably a v1 event is dropped, not guessed at
 *
 * `dayIndex` is clamped into the week by `instantAt`/`dateOnlyAt`, so an
 * out-of-range index lands on the nearest real day rather than `undefined`.
 */
export function migrateV1(raw: unknown, now: Date = new Date()): CalEvent[] {
  if (!Array.isArray(raw)) return [];
  const week = resolveView("week", 1, now);
  const out: CalEvent[] = [];

  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== "string" || !item.id) continue;
    const day = num(item.dayIndex);
    if (day === null) continue;

    const base = {
      id: item.id,
      title: typeof item.title === "string" ? item.title : "",
      color: color(item.color),
      ...carryOptional(item),
    };

    if (item.allDay === true) {
      // v1 `endDayIndex` was INCLUSIVE and defaulted to `dayIndex`
      const endDay = Math.max(day, num(item.endDayIndex) ?? day);
      out.push({
        ...base,
        allDay: true,
        start: dateOnlyAt(week, day),
        end: dateOnlyAfter(week, endDay),
      });
      continue;
    }

    const startMin = num(item.startMin);
    const endMin = num(item.endMin);
    if (startMin === null || endMin === null) continue;
    out.push({
      ...base,
      start: instantAt(week, day, startMin),
      end: instantAt(week, day, endMin),
    });
  }
  return out;
}

/* ── the reader ────────────────────────────────────────────────────── */

export interface ReadResult {
  events: CalEvent[];
  /** true when the payload was v1 and the caller should write v2 back */
  migrated: boolean;
}

/**
 * Read a persisted payload of any known version.
 *
 * Accepts `{ v: 2, events }` and a bare array (v1). Returns `null` for
 * anything else — corrupt JSON, a future version, an object of the wrong
 * shape — so the caller keeps its seeds rather than rendering nonsense.
 */
export function readPayload(raw: unknown, now: Date = new Date()): ReadResult | null {
  if (Array.isArray(raw)) {
    const events = migrateV1(raw, now);
    return totalLoss(raw.length, events.length)
      ? null
      : { events, migrated: true };
  }
  if (!isRecord(raw)) return null;
  if (raw.v !== PAYLOAD_VERSION) return null; // v3 written by a newer build
  if (!Array.isArray(raw.events)) return null;
  const events = raw.events.filter(isV2Event).map(normaliseV2);
  return totalLoss(raw.events.length, events.length)
    ? null
    : { events, migrated: false };
}

/**
 * "We couldn't read any of your data" is not the same as "you have no data".
 *
 * Dropping unreadable entries is right — one corrupt event shouldn't cost you
 * the other nine. But when a non-empty payload survives validation with
 * *nothing* left, that is corruption, a shape from a build we don't
 * understand, or a bug in the validator — and returning `[]` renders a blank
 * calendar that then gets saved back over the original on the next commit.
 * Returning `null` keeps the seeds and leaves the stored copy untouched, so
 * the data is still there to recover.
 *
 * A genuinely emptied calendar (`events: []`) is honoured — length 0 in,
 * length 0 out, no loss.
 */
const totalLoss = (before: number, after: number) => before > 0 && after === 0;
