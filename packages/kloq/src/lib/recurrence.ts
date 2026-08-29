/**
 * Recurrence — expansion (PLAN.md 11b) and instance semantics (11c).
 *
 * `lib/rrule.ts` turns an `RRULE` string into structure and back. This file is
 * the layer above it: it turns that structure into *occurrences*, and turns a
 * user's "this event / this and following / all events" answer into a plan of
 * store operations. Both halves are pure — no React, no DOM, no store import —
 * so the dialog is only ever a chooser and every rule below is unit-testable.
 *
 * Four rules of the house:
 *
 * 1. **A seam, not a dependency.** PLAN.md is explicit that we must not take
 *    the `rrule` package. The built-in {@link expandRecurrence} covers exactly
 *    what our own builder emits; anything richer (or a backend that already
 *    knows the answer) is registered through {@link registerRecurrenceEngine},
 *    the same shape as `registerNetworkSim`.
 * 2. **Bounded, always.** `FREQ=DAILY` with no `UNTIL` is an infinite series,
 *    and a range-based expansion of one must never run away. Every loop is
 *    capped ({@link DEFAULT_MAX_ITERATIONS}, {@link DEFAULT_OCCURRENCE_LIMIT})
 *    and reports `truncated: true` rather than hanging.
 * 3. **Wall-clock, never elapsed milliseconds.** An occurrence keeps the
 *    time the clock shows: a 9am standup is 9am on both sides of a DST
 *    boundary. Every occurrence start is *constructed from calendar fields*
 *    (`new Date(y, m, d, h, min)`) and every end is `instantPlus(start,
 *    duration)` — the same rule `calendar-types.test.ts` pins for the drag
 *    commits, and for the same reason: adding a fixed offset collapses a 1h
 *    meeting to 0h on a spring-forward morning.
 * 4. **Nothing we can't expand is invented.** A rule that doesn't parse, or
 *    that carries a property we don't model (`BYWEEKNO`, `BYYEARDAY`, …),
 *    degrades to a single occurrence at the master's own start — today's
 *    behaviour — rather than to a plausible-looking wrong series.
 *
 * ## `exdates` — a field `CalEvent` does not have yet
 *
 * "Delete this event" from a series is an `EXDATE` on the master. `CalEvent`
 * has no place to keep one, and this file does not own `calendar-types.ts`, so
 * the field is carried here as {@link RecurrenceFields} and read through
 * {@link exdatesOf}. It is structurally additive: a payload with `exdates`
 * round-trips through the store, persistence and history untouched. The field
 * wants to move onto `CalEventCore` — see the report in the PR.
 */

import {
  addDays,
  asPlacementId,
  formatInstant,
  instantPlus,
  parseInstant,
  toDateOnlyString,
  wallMinutesBetween,
  type CalEvent,
  type CalEventPatch,
  type Instant,
  type PlacementId,
  type StoreId,
} from "./calendar-types";
import {
  parseRRule,
  serializeRRule,
  untilFromDate,
  untilToDate,
  WEEKDAY_CODES,
  type RRuleParts,
  type RRuleWeekday,
} from "./rrule";
import { MS_PER_DAY, MINUTES_PER_DAY, daysInMonth } from "./date-math";

/* -------------------------------------------------------------------------
 * Types
 * ---------------------------------------------------------------------- */

/**
 * The recurrence fields `CalEvent` doesn't carry yet.
 *
 * `exdates` are the excluded occurrence starts, in the same `Instant` spelling
 * the series produces. `recurrenceId` marks a *detached* event — the single
 * event "edit this occurrence" left behind — and holds the occurrence start it
 * replaces, which is RFC 5545's `RECURRENCE-ID`.
 */
export interface RecurrenceFields {
  exdates?: Instant[];
  recurrenceId?: Instant;
}

/** A store event that may carry the recurrence fields above. */
export type RecurringEvent = CalEvent & RecurrenceFields;

/** Half-open window `[start, end)` an expansion is asked about. */
export interface DateRange {
  start: Date;
  end: Date;
}

/** One materialised instance of a series. */
export interface Occurrence {
  /** wall-clock start, in the same spelling `CalEvent.start` uses */
  start: Instant;
  /** `start` + the master's WALL-CLOCK duration */
  end: Instant;
  /** 0-based ordinal within the whole series, counted from `DTSTART` */
  index: number;
  /** `index === 0` — the occurrence the master itself sits on */
  isFirst: boolean;
}

export interface ExpandOptions {
  /** Max occurrences returned. Beyond it, `truncated` is true. */
  limit?: number;
  /** Max candidate periods walked. The runaway guard. */
  maxIterations?: number;
}

export interface Expansion {
  occurrences: Occurrence[];
  /**
   * A bound was hit, so this is a PREFIX of the real answer. Surfaces as
   * "showing the first N" rather than as a silently short calendar.
   */
  truncated: boolean;
}

/**
 * The expansion seam. A host can register `rrule`, a backend, or a cache.
 *
 * The contract: return every occurrence whose own `[start, end)` OVERLAPS
 * `range` — not only those starting inside it, or a multi-day all-day span
 * would vanish the moment its first day scrolled off the top of the view.
 */
export type ExpandRecurrenceFn = (
  event: CalEvent,
  range: DateRange,
  opts?: ExpandOptions,
) => Expansion;

/** ~a year of daily occurrences; far more than any view can draw. */
export const DEFAULT_OCCURRENCE_LIMIT = 1000;
/**
 * Candidate periods walked before giving up. Expansion always counts from
 * `DTSTART` (it has to: `COUNT` is ordinal), so this is what stops a daily
 * series anchored in 1970 from spinning — and what stops a malformed range.
 */
export const DEFAULT_MAX_ITERATIONS = 10_000;

/* -------------------------------------------------------------------------
 * Instance identity
 *
 * The crux of the projection work. The node registry is a
 * `Map<string, HTMLElement>` keyed by event id, and so are the React keys,
 * `data-cal-event`, the FLIP view-switch snapshot and the overlap layout map.
 * Twelve instances of one master would collide in all five.
 *
 * So a PLACEMENT is keyed by `${masterId}#${occurrenceStart}` — and, for an
 * event with no rule, by the bare master id. That asymmetry is deliberate:
 * every non-recurring event keeps byte-identical identity, so nothing that
 * works today changes, and the compound form appears exactly where the
 * collision would have been.
 * ---------------------------------------------------------------------- */

const KEY_SEP = "#";

/**
 * Segment separator. A cross-midnight event is placed once per visible day it
 * touches (`lib/projection.ts`), and those placements need distinct ids for
 * exactly the reasons occurrences do — React keys, `data-cal-event`, the node
 * registry, the FLIP snapshot, the overlap map.
 *
 * `@` rather than a second `#` so the two axes never have to be told apart by
 * position: a recurring instance that also crosses midnight is
 * `master#2026-02-11T23:00:00@1`, and stripping the suffixes right-to-left
 * gets back to `master` without ambiguity. `@` is also not a character
 * `formatInstant` can emit, so it can never appear inside the occurrence half.
 */
const SEG_SEP = "@";

/** `("ev-1", "2026-02-11T09:00:00Z")` → `"ev-1#2026-02-11T09:00:00Z"`. */
export const occurrenceKey = (
  id: string,
  start?: Instant | null,
): PlacementId => asPlacementId(start ? `${id}${KEY_SEP}${start}` : id);

/**
 * `(key, 0, 2)` → `` `${key}@0` ``; a single-segment placement keeps `key`
 * byte for byte, so nothing that doesn't cross midnight changes identity.
 */
export const segmentKey = (
  key: string,
  index: number,
  count: number,
): PlacementId => asPlacementId(count > 1 ? `${key}${SEG_SEP}${index}` : key);

/** The segment index encoded in a placement key, or `null` for an unsplit one. */
export function segmentIndexOf(key: string): number | null {
  const at = key.lastIndexOf(SEG_SEP);
  if (at <= 0) return null;
  const tail = key.slice(at + 1);
  if (!/^\d+$/.test(tail)) return null;
  return Number(tail);
}

/** A placement key with any segment suffix removed. */
export function withoutSegment(key: string): string {
  const at = key.lastIndexOf(SEG_SEP);
  return at > 0 && segmentIndexOf(key) !== null ? key.slice(0, at) : key;
}

/** Does this string carry an occurrence suffix? */
export function isOccurrenceKey(key: string): boolean {
  return occurrenceStartOf(key) !== null;
}

/**
 * The occurrence start encoded in a placement key, or `null` for a bare id.
 *
 * Split on the LAST separator and validated as an instant, so a master id that
 * itself contains a `#` still resolves. The segment suffix, if any, comes off
 * first — it is always the outermost.
 */
export function occurrenceStartOf(key: string): Instant | null {
  const base = withoutSegment(key);
  const at = base.lastIndexOf(KEY_SEP);
  if (at <= 0) return null;
  const candidate = base.slice(at + 1);
  return Number.isNaN(parseInstant(candidate)) ? null : candidate;
}

/**
 * The STORE id behind a placement key. Every `store.get/update/remove` call
 * that is handed a `PlacedEvent.id` must go through this — and the branded
 * {@link PlacementId} is what makes the compiler insist on it.
 */
export function masterIdOf(key: PlacementId | string): string {
  const base = withoutSegment(key);
  const at = base.lastIndexOf(KEY_SEP);
  if (at <= 0) return base;
  return occurrenceStartOf(base) === null ? base : base.slice(0, at);
}

/**
 * Every registered node belonging to a store id — the master's own, plus one
 * per instance.
 *
 * The node registry (`calendar-app.tsx`) is keyed by PLACEMENT id, but every
 * caller that reaches into it — the optimistic-revert FLIP, the undo flash,
 * scroll-into-view after a create — is holding a STORE id. Rather than teach
 * each of them about the key format, they ask here.
 */
export function nodesFor<T>(registry: Map<string, T>, id: string): T[] {
  return entriesFor(registry, id).map(([, node]) => node);
}

/**
 * As {@link nodesFor}, but keeping each node's PLACEMENT id.
 *
 * What a FLIP needs. Cross-midnight splitting made "one store id, several
 * nodes" the ordinary case rather than the recurring-series case, and a
 * before/after rect map has to be keyed by the thing that identifies a *node* —
 * otherwise the second segment of an event springs from the first one's rect.
 */
export function entriesFor<T>(
  registry: Map<string, T>,
  id: string,
): [PlacementId, T][] {
  const exact = registry.get(id);
  if (exact !== undefined) return [[asPlacementId(id), exact]];
  const out: [PlacementId, T][] = [];
  for (const [key, node] of registry) {
    if (masterIdOf(key) === id) out.push([asPlacementId(key), node]);
  }
  return out;
}

/** The first node for a store id — what a single-target animation wants. */
export function nodeFor<T>(registry: Map<string, T>, id: string): T | undefined {
  return nodesFor(registry, id)[0];
}

/** The excluded occurrence starts on an event. Always an array. */
export const exdatesOf = (event: CalEvent): Instant[] =>
  (event as RecurringEvent).exdates ?? [];

/** Is this event a detached override of one occurrence of a series? */
export const recurrenceIdOf = (event: CalEvent): Instant | undefined =>
  (event as RecurringEvent).recurrenceId;

/* -------------------------------------------------------------------------
 * Engine registration
 * ---------------------------------------------------------------------- */

let engine: ExpandRecurrenceFn | null = null;

/**
 * Substitute the expansion engine process-wide. Pass `null` to restore the
 * built-in. Mirrors `registerNetworkSim` — register once, at the app edge.
 */
export function registerRecurrenceEngine(fn: ExpandRecurrenceFn | null): void {
  engine = fn;
}

/** The registered engine, or the built-in {@link expandRecurrence}. */
export function getRecurrenceEngine(): ExpandRecurrenceFn {
  return engine ?? expandRecurrence;
}

/* -------------------------------------------------------------------------
 * Calendar-field helpers
 *
 * Everything here works in LOCAL calendar fields, never in elapsed
 * milliseconds — see rule 3 at the top of the file.
 * ---------------------------------------------------------------------- */

/** Days in a 1-based month, computed in UTC so the ambient zone can't skew it. */
const weekdayIndexOf = (code: RRuleWeekday) => WEEKDAY_CODES.indexOf(code);

/** Local midnight of a `{y, m (1-based), d}` triple. */
const localDate = (y: number, m: number, d: number) => new Date(y, m - 1, d);

/** Every day-of-month in `(y, m)` that falls on `weekday`, ascending. */
function daysOfWeekday(y: number, m: number, weekday: number): number[] {
  const len = daysInMonth(y, m);
  const first = localDate(y, m, 1).getDay();
  const out: number[] = [];
  for (let d = 1 + ((weekday - first + 7) % 7); d <= len; d += 7) out.push(d);
  return out;
}

/** `BYSETPOS` over a period's sorted candidate list. 1-based, negatives count back. */
function applySetPos<T>(items: T[], setPos: readonly number[] | undefined): T[] {
  if (!setPos?.length) return items;
  const out: T[] = [];
  for (const pos of setPos) {
    const i = pos > 0 ? pos - 1 : items.length + pos;
    if (i >= 0 && i < items.length && !out.includes(items[i])) out.push(items[i]);
  }
  return out.sort(
    (a, b) => items.indexOf(a) - items.indexOf(b),
  );
}

/**
 * Can the built-in engine expand this rule faithfully?
 *
 * Everything `parseRRule` models is supported — `FREQ`, `INTERVAL`, `BYDAY`
 * (plain and ordinal), `BYMONTHDAY`, `BYMONTH`, `BYSETPOS`, `COUNT`, `UNTIL`,
 * `WKST`. A rule carrying anything else keeps it on `RRuleParts.extra`, and
 * expanding without honouring it would draw a series the user did not write.
 */
export function canExpand(rule: string | RRuleParts | null | undefined): boolean {
  if (rule === null || rule === undefined || rule === "") return false;
  const parts = typeof rule === "string" ? parseRRule(rule) : rule;
  if (!parts) return false;
  return !parts.extra?.length;
}

/* -------------------------------------------------------------------------
 * expandRecurrence
 * ---------------------------------------------------------------------- */

/** The master's shape, resolved once per expansion. */
interface Anchor {
  allDay: boolean;
  date: Date;
  hour: number;
  minute: number;
  second: number;
  /** wall-clock minutes from start to end; whole days when all-day */
  durationMin: number;
}

function anchorOf(event: CalEvent, startMs: number): Anchor {
  const date = new Date(startMs);
  const allDay = event.allDay === true;
  return {
    allDay,
    date,
    hour: allDay ? 0 : date.getHours(),
    minute: allDay ? 0 : date.getMinutes(),
    second: allDay ? 0 : date.getSeconds(),
    durationMin: Math.max(
      allDay ? MINUTES_PER_DAY : 0,
      wallMinutesBetween(event.start, event.end),
    ),
  };
}

/**
 * A candidate day → the occurrence's instants.
 *
 * The start is CONSTRUCTED from calendar fields carrying the master's
 * wall-clock time, so 9am stays 9am across a DST boundary; the end steps from
 * that materialised start, so a spring-forward gap is skipped once rather than
 * swallowed twice (`instantPlus`, and the regression it exists for, in
 * `calendar-types.test.ts`).
 */
function materialise(anchor: Anchor, day: Date): { start: Instant; end: Instant } {
  if (anchor.allDay) {
    const start = toDateOnlyString(day);
    const days = Math.max(1, Math.round(anchor.durationMin / MINUTES_PER_DAY));
    return { start, end: toDateOnlyString(addDays(day, days)) };
  }
  const start = formatInstant(
    new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      anchor.hour,
      anchor.minute,
      anchor.second,
      0,
    ),
  );
  return { start, end: instantPlus(start, anchor.durationMin) };
}

/** Candidate days of one period, ascending, before `BYSETPOS`. */
function candidatesFor(
  parts: RRuleParts,
  anchor: Anchor,
  cursor: { y: number; m: number; d: number },
): Date[] {
  const byDay = parts.byDay ?? [];
  const byMonthDay = parts.byMonthDay ?? [];
  const byMonth = parts.byMonth;

  /** Day-numbers within one month, from BYMONTHDAY / BYDAY / the anchor. */
  const withinMonth = (y: number, m: number): number[] => {
    const len = daysInMonth(y, m);
    const days = new Set<number>();
    if (byMonthDay.length) {
      for (const md of byMonthDay) {
        const d = md > 0 ? md : len + md + 1;
        // BYMONTHDAY=31 simply doesn't occur in a 30-day month — RFC 5545
        // §3.3.10 says invalid dates are ignored, NOT clamped to the 30th.
        if (d >= 1 && d <= len) days.add(d);
      }
    } else if (byDay.length) {
      for (const entry of byDay) {
        const all = daysOfWeekday(y, m, weekdayIndexOf(entry.weekday));
        if (entry.ordinal === undefined) {
          for (const d of all) days.add(d);
          continue;
        }
        const i = entry.ordinal > 0 ? entry.ordinal - 1 : all.length + entry.ordinal;
        if (i >= 0 && i < all.length) days.add(all[i]);
      }
    } else {
      // no BY-part: the anchor's own day of the month, skipping months that
      // are too short (a 31st monthly series has no February)
      const d = anchor.date.getDate();
      if (d <= len) days.add(d);
    }
    return [...days].sort((a, b) => a - b);
  };

  const inMonth = (d: Date) => !byMonth?.length || byMonth.includes(d.getMonth() + 1);

  switch (parts.freq) {
    case "DAILY": {
      const day = localDate(cursor.y, cursor.m, cursor.d);
      if (!inMonth(day)) return [];
      if (byDay.length && !byDay.some((b) => weekdayIndexOf(b.weekday) === day.getDay()))
        return [];
      if (byMonthDay.length) {
        const len = daysInMonth(cursor.y, cursor.m);
        const ok = byMonthDay.some(
          (md) => (md > 0 ? md : len + md + 1) === day.getDate(),
        );
        if (!ok) return [];
      }
      return [day];
    }
    case "WEEKLY": {
      const weekStart = localDate(cursor.y, cursor.m, cursor.d);
      const offsets = byDay.length
        ? byDay.map(
            (b) =>
              (weekdayIndexOf(b.weekday) - weekStart.getDay() + 7) % 7,
          )
        : [0];
      return [...new Set(offsets)]
        .sort((a, b) => a - b)
        .map((o) => addDays(weekStart, o))
        .filter(inMonth);
    }
    case "MONTHLY": {
      if (byMonth?.length && !byMonth.includes(cursor.m)) return [];
      return withinMonth(cursor.y, cursor.m).map((d) => localDate(cursor.y, cursor.m, d));
    }
    case "YEARLY": {
      const months = byMonth?.length ? [...byMonth].sort((a, b) => a - b) : [cursor.m];
      const out: Date[] = [];
      for (const m of months) {
        for (const d of withinMonth(cursor.y, m)) out.push(localDate(cursor.y, m, d));
      }
      return out.sort((a, b) => a.getTime() - b.getTime());
    }
  }
}

/** Where the first period starts, and how the cursor steps. */
function periodStart(parts: RRuleParts, anchor: Anchor): { y: number; m: number; d: number } {
  const d = anchor.date;
  if (parts.freq === "WEEKLY") {
    // RFC 5545: weekly intervals are counted in WKST-aligned weeks
    const wkst = weekdayIndexOf(parts.wkst ?? "MO");
    const back = (d.getDay() - wkst + 7) % 7;
    const start = addDays(d, -back);
    return { y: start.getFullYear(), m: start.getMonth() + 1, d: start.getDate() };
  }
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
}

function advance(
  parts: RRuleParts,
  cursor: { y: number; m: number; d: number },
  interval: number,
): { y: number; m: number; d: number } {
  switch (parts.freq) {
    case "DAILY":
    case "WEEKLY": {
      const step = parts.freq === "DAILY" ? interval : interval * 7;
      const next = addDays(localDate(cursor.y, cursor.m, cursor.d), step);
      return { y: next.getFullYear(), m: next.getMonth() + 1, d: next.getDate() };
    }
    case "MONTHLY": {
      const total = cursor.y * 12 + (cursor.m - 1) + interval;
      return { y: Math.floor(total / 12), m: (total % 12) + 1, d: 1 };
    }
    case "YEARLY":
      return { y: cursor.y + interval, m: cursor.m, d: 1 };
  }
}

/** Does an occurrence's own span overlap the queried window? */
const overlaps = (start: Instant, end: Instant, range: DateRange) => {
  const s = parseInstant(start);
  const e = parseInstant(end);
  return e > range.start.getTime() && s < range.end.getTime();
};

/**
 * Every occurrence of `event` overlapping `range`.
 *
 * An event with no rule — or one carrying a property we don't model — expands
 * to itself, which is exactly what the calendar did before expansion existed.
 * Occurrences excluded by `exdates` are skipped but still consume an ordinal,
 * so `COUNT` keeps counting the series, not the survivors (RFC 5545 §3.8.5.1).
 */
export function expandRecurrence(
  event: CalEvent,
  range: DateRange,
  opts: ExpandOptions = {},
): Expansion {
  const limit = opts.limit ?? DEFAULT_OCCURRENCE_LIMIT;
  const maxIterations = opts.maxIterations ?? DEFAULT_MAX_ITERATIONS;
  const startMs = parseInstant(event.start);
  if (Number.isNaN(startMs)) return { occurrences: [], truncated: false };

  const parts = event.rrule ? parseRRule(event.rrule) : null;
  const single: Occurrence = {
    start: event.start,
    end: event.end,
    index: 0,
    isFirst: true,
  };
  if (!parts || !canExpand(parts)) {
    return {
      occurrences: overlaps(event.start, event.end, range) ? [single] : [],
      truncated: false,
    };
  }

  const anchor = anchorOf(event, startMs);
  const interval = Math.max(1, parts.interval ?? 1);
  const untilMs = parts.until ? untilToDate(parts.until).getTime() : null;
  /**
   * Exclusions, matched two ways: exactly as written, and by calendar day. The
   * second is what makes a hand-written `exdates: ["2026-02-11"]` mean "not
   * that day" rather than "not midnight that day".
   */
  const skip = new Set<string>();
  for (const x of exdatesOf(event)) {
    skip.add(x);
    skip.add(dayKeyOf(x));
  }

  const occurrences: Occurrence[] = [];
  let cursor = periodStart(parts, anchor);
  let index = 0;
  let iterations = 0;
  let truncated = false;

  outer: while (iterations < maxIterations) {
    iterations += 1;
    const periodMs = localDate(cursor.y, cursor.m, cursor.d).getTime();
    // The period itself is already past the window — nothing later can land
    // inside it, and without this a COUNT-less rule never terminates.
    if (periodMs > range.end.getTime()) break;

    for (const day of periodDays(parts, anchor, cursor)) {
      const { start, end } = materialise(anchor, day);
      const ms = parseInstant(start);
      // RFC 5545: no occurrence precedes DTSTART, whatever the BY-parts say
      if (ms < startMs) continue;
      if (untilMs !== null && ms > untilMs) break outer;
      if (parts.count !== undefined && index >= parts.count) break outer;

      const ordinal = index;
      index += 1;
      if (skip.has(start) || skip.has(dayKeyOf(start))) continue;
      // …an excluded occurrence still consumed its ordinal above
      if (!overlaps(start, end, range)) continue;
      occurrences.push({ start, end, index: ordinal, isFirst: ordinal === 0 });
      if (occurrences.length >= limit) {
        truncated = true;
        break outer;
      }
    }

    cursor = advance(parts, cursor, interval);
  }
  if (iterations >= maxIterations) truncated = true;

  return { occurrences, truncated };
}

/** Local calendar day of an instant — how a date-only `EXDATE` matches. */
const dayKeyOf = (instant: Instant): string => {
  const ms = parseInstant(instant);
  return Number.isNaN(ms) ? instant : toDateOnlyString(new Date(ms));
};

/**
 * A period's candidate days, `BYSETPOS` applied.
 *
 * `BYSETPOS` is a fact about the whole period — "the last weekday of the
 * month" can only be picked once every candidate in the month is known — which
 * is why it sits here rather than inside `candidatesFor`.
 */
const periodDays = (
  parts: RRuleParts,
  anchor: Anchor,
  cursor: { y: number; m: number; d: number },
) => applySetPos(candidatesFor(parts, anchor, cursor), parts.bySetPos);

/* -------------------------------------------------------------------------
 * Walking a series — the panel's ‹ › instance stepper
 * ---------------------------------------------------------------------- */

/** Widening lookahead windows, in days. A 5-yearly series is still findable. */
const LOOKAHEAD_DAYS = [40, 400, 4000, 40_000];

/** The occurrence at exactly `start`, or `null` if the series has none there. */
export function occurrenceAt(event: CalEvent, start: Instant): Occurrence | null {
  const ms = parseInstant(start);
  if (Number.isNaN(ms)) return null;
  const { occurrences } = getRecurrenceEngine()(event, {
    start: new Date(ms),
    end: new Date(ms + 1),
  });
  return occurrences.find((o) => o.start === start) ?? occurrences[0] ?? null;
}

/** The next occurrence strictly after `from`, or `null` at the end of a series. */
export function nextOccurrence(event: CalEvent, from: Instant): Occurrence | null {
  const ms = parseInstant(from);
  if (Number.isNaN(ms)) return null;
  const expand = getRecurrenceEngine();
  for (const days of LOOKAHEAD_DAYS) {
    const { occurrences, truncated } = expand(event, {
      start: new Date(ms + 1),
      end: new Date(ms + days * MS_PER_DAY),
    });
    const hit = occurrences.find((o) => parseInstant(o.start) > ms);
    if (hit) return hit;
    if (truncated) return null;
  }
  return null;
}

/** The occurrence immediately before `before`, or `null` at the start. */
export function previousOccurrence(
  event: CalEvent,
  before: Instant,
): Occurrence | null {
  const ms = parseInstant(before);
  if (Number.isNaN(ms)) return null;
  const startMs = parseInstant(event.start);
  if (Number.isNaN(startMs) || startMs >= ms) return null;
  const { occurrences } = getRecurrenceEngine()(event, {
    start: new Date(startMs),
    end: new Date(ms),
  });
  for (let i = occurrences.length - 1; i >= 0; i -= 1) {
    if (parseInstant(occurrences[i].start) < ms) return occurrences[i];
  }
  return null;
}

/* -------------------------------------------------------------------------
 * Instance semantics — the three scopes
 * ---------------------------------------------------------------------- */

/** The question the dialog asks, and the only answers there are. */
export type RecurrenceScope = "this" | "following" | "all";

export const RECURRENCE_SCOPES: readonly RecurrenceScope[] = [
  "this",
  "following",
  "all",
];

/**
 * One store operation. A plan is a list of these and nothing else, so applying
 * one goes through the ordinary commit path — persistence, the optimistic
 * `onCommit` seam and undo/redo all see it as the changes it really is.
 */
export type RecurrenceOp =
  | { type: "add"; event: RecurringEvent }
  | { type: "update"; id: StoreId; patch: CalEventPatch & RecurrenceFields }
  | { type: "remove"; id: StoreId };

export interface RecurrencePlan {
  ops: RecurrenceOp[];
  /** The event that should be SELECTED afterwards, if it isn't the master. */
  selectId?: string;
}

export interface ScopeOptions {
  /** Id factory for the detached / split event. Required for those scopes. */
  makeId?: () => string;
}

/** The minimum of `KloqStore` a plan needs. Keeps this file free of the store. */
export interface PlanTarget {
  add(event: CalEvent): void;
  update(id: StoreId, patch: CalEventPatch): void;
  remove(id: StoreId): void;
}

/** Run a plan against a store. The whole reason a plan is data, not effects. */
export function applyPlan(target: PlanTarget, plan: RecurrencePlan): void {
  for (const op of plan.ops) {
    if (op.type === "add") target.add(op.event as CalEvent);
    else if (op.type === "update") target.update(op.id, op.patch as CalEventPatch);
    else target.remove(op.id);
  }
}

const EMPTY_PLAN: RecurrencePlan = { ops: [] };

let detachCounter = 0;
const defaultMakeId = () => `rec-${Date.now().toString(36)}-${(detachCounter += 1)}`;

/** Shift an instant by wall-clock minutes, keeping all-day events date-only. */
function shifted(allDay: boolean, instant: Instant, minutes: number): Instant {
  if (!allDay) return instantPlus(instant, minutes);
  const ms = parseInstant(instant);
  if (Number.isNaN(ms)) return instant;
  return toDateOnlyString(addDays(new Date(ms), Math.round(minutes / MINUTES_PER_DAY)));
}

/** `start` + a wall-clock duration, in the event's own spelling. */
function endFrom(allDay: boolean, start: Instant, minutes: number): Instant {
  if (!allDay) return instantPlus(start, minutes);
  const ms = parseInstant(start);
  if (Number.isNaN(ms)) return start;
  return toDateOnlyString(
    addDays(new Date(ms), Math.max(1, Math.round(minutes / MINUTES_PER_DAY))),
  );
}

/** `UNTIL` that stops a series just BEFORE `start`. */
function untilBefore(allDay: boolean, start: Instant): RRuleParts["until"] {
  const ms = parseInstant(start);
  if (allDay) return untilFromDate(addDays(new Date(ms), -1));
  // one second earlier, in local wall-clock fields — `untilToDate` reads them
  // floating, so no timezone conversion enters the round-trip
  return untilFromDate(new Date(ms - 1000), { withTime: true, utc: false });
}

/**
 * The master's rule, trimmed to stop before `occurrence`.
 *
 * `COUNT` is *not* converted to `UNTIL`: a counted series that splits keeps
 * counting, so the head takes the occurrences before the split and the tail
 * takes the rest. Converting would quietly change how many meetings exist.
 */
function trimRule(
  master: CalEvent,
  parts: RRuleParts,
  occurrence: Occurrence,
): { head: string; tail: string } {
  if (parts.count !== undefined) {
    const head = { ...parts, count: Math.max(1, occurrence.index) };
    const tail = { ...parts, count: Math.max(1, parts.count - occurrence.index) };
    return { head: serializeRRule(head), tail: serializeRRule(tail) };
  }
  const head: RRuleParts = { ...parts };
  delete head.count;
  head.until = untilBefore(master.allDay === true, occurrence.start);
  return { head: serializeRRule(head), tail: serializeRRule(parts) };
}

/** The `exdates` that belong to each side of a split. */
function splitExdates(master: CalEvent, at: Instant) {
  const ms = parseInstant(at);
  const all = exdatesOf(master);
  return {
    head: all.filter((x) => parseInstant(x) < ms),
    tail: all.filter((x) => parseInstant(x) >= ms),
  };
}

const orUndefined = <T,>(list: T[]) => (list.length ? list : undefined);

/**
 * Delete one occurrence, the tail of a series, or the whole thing.
 *
 * - `"this"` → an `EXDATE` on the master. The series is otherwise untouched,
 *   which is why the exclusion still consumes an ordinal in `COUNT`.
 * - `"following"` → the master stops before this occurrence (`UNTIL`, or a
 *   reduced `COUNT`). Deleting from the FIRST occurrence deletes the series,
 *   because a series that ends before it begins is not a thing.
 * - `"all"` → remove the master.
 */
export function deleteOccurrence(
  master: CalEvent,
  occurrence: Occurrence,
  scope: RecurrenceScope,
): RecurrencePlan {
  const parts = master.rrule ? parseRRule(master.rrule) : null;
  if (!parts || scope === "all" || (scope === "following" && occurrence.isFirst)) {
    return { ops: [{ type: "remove", id: master.id }] };
  }

  if (scope === "this") {
    const exdates = [...exdatesOf(master), occurrence.start];
    return { ops: [{ type: "update", id: master.id, patch: { exdates } }] };
  }

  const { head } = trimRule(master, parts, occurrence);
  const exdates = splitExdates(master, occurrence.start).head;
  return {
    ops: [
      {
        type: "update",
        id: master.id,
        patch: { rrule: head, exdates: orUndefined(exdates) },
      },
    ],
  };
}

/**
 * Edit one occurrence, the tail of a series, or the whole thing.
 *
 * `patch` is in STORE space, exactly like `KloqStore.update`. When it carries
 * a `start` it is read as "this occurrence moves there":
 *
 * - `"this"` → an `EXDATE` on the master plus a DETACHED single event carrying
 *   `recurrenceId`. Detaching is what makes the panel's per-keystroke edits
 *   safe: after it, there is no series to disambiguate.
 * - `"following"` → the master stops before this occurrence and a NEW master
 *   starts at it, carrying the same rule and the patch. Editing from the first
 *   occurrence is just "all", with no split — the head would be empty.
 * - `"all"` → the master itself. A moved `start` becomes a wall-clock SHIFT of
 *   the master (an occurrence three weeks in is not the master's own start),
 *   so "move the series 30 minutes later" means what it says.
 */
export function editOccurrence(
  master: CalEvent,
  occurrence: Occurrence,
  patch: CalEventPatch & RecurrenceFields,
  scope: RecurrenceScope,
  opts: ScopeOptions = {},
): RecurrencePlan {
  const parts = master.rrule ? parseRRule(master.rrule) : null;
  const allDay = (patch.allDay ?? master.allDay) === true;

  if (!parts || scope === "all" || (scope === "following" && occurrence.isFirst)) {
    return { ops: [{ type: "update", id: master.id, patch: shiftAll(master, occurrence, patch) }] };
  }

  const makeId = opts.makeId ?? defaultMakeId;
  const start = patch.start ?? occurrence.start;
  const end =
    patch.end ??
    endFrom(allDay, start, wallMinutesBetween(occurrence.start, occurrence.end));

  if (scope === "this") {
    const id = makeId();
    const detached = {
      ...master,
      ...patch,
      id,
      start,
      end,
      // a detached instance is a single event: no rule, no exclusions of its
      // own, and a RECURRENCE-ID pointing at the slot it replaces
      rrule: undefined,
      exdates: undefined,
      recurrenceId: occurrence.start,
    } as RecurringEvent;
    return {
      ops: [
        {
          type: "update",
          id: master.id,
          patch: { exdates: [...exdatesOf(master), occurrence.start] },
        },
        { type: "add", event: detached },
      ],
      selectId: id,
    };
  }

  // "this and following": the master ends, a new master begins here
  const id = makeId();
  const { head, tail } = trimRule(master, parts, occurrence);
  const exdates = splitExdates(master, occurrence.start);
  const next = {
    ...master,
    ...patch,
    id,
    start,
    end,
    rrule: tail,
    exdates: orUndefined(exdates.tail),
  } as RecurringEvent;
  return {
    ops: [
      {
        type: "update",
        id: master.id,
        patch: { rrule: head, exdates: orUndefined(exdates.head) },
      },
      { type: "add", event: next },
    ],
    selectId: id,
  };
}

/**
 * The "all events" patch: a `start` on one occurrence becomes a shift of the
 * master by the same wall-clock delta.
 */
function shiftAll(
  master: CalEvent,
  occurrence: Occurrence,
  patch: CalEventPatch & RecurrenceFields,
): CalEventPatch & RecurrenceFields {
  if (patch.start === undefined) return patch;
  const allDay = (patch.allDay ?? master.allDay) === true;
  const delta = wallMinutesBetween(occurrence.start, patch.start);
  const duration =
    patch.end !== undefined
      ? wallMinutesBetween(patch.start, patch.end)
      : wallMinutesBetween(master.start, master.end);
  const start = shifted(allDay, master.start, delta);
  return { ...patch, start, end: endFrom(allDay, start, duration) };
}

/** Nothing to do — exported so a caller can treat "no series" uniformly. */
export const emptyPlan = (): RecurrencePlan => EMPTY_PLAN;
