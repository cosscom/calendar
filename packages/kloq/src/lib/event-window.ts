/**
 * The cheap "is this event anywhere near the view" test.
 *
 * ## Why this exists
 *
 * `projectEvents` walks every event in the store on every view change, and at
 * realistic scale almost none of them are on screen: a year of events with one
 * week visible means ~2% of the store overlaps the view and 98% of the work is
 * parsing instants for events that are then thrown away. Measured, that is the
 * single dominant cost in the calendar's pure layer (50k events: 73ms for a
 * week — five dropped frames per arrow-key press).
 *
 * ## Why a string compare and not an index
 *
 * The obvious fix is a sorted index or an interval tree. Both are wrong here
 * for the same reason: **the event array changes on every commit** — a drag, an
 * undo, a colour change, an optimistic revert — so any structure would be
 * rebuilt (an O(n log n) sort) more often than it is queried, and it would have
 * to be invalidated correctly from a dozen call sites.
 *
 * An `Instant` is an ISO-8601 string, and ISO-8601 was designed so that
 * lexicographic order *is* chronological order. So the test is two string
 * comparisons against two precomputed `"YYYY-MM-DD"` bounds: no allocation, no
 * parsing, no state, nothing to invalidate, and it is correct for a store that
 * is rebuilt from scratch every render.
 *
 * ## The three ways it refuses to answer
 *
 * It is a *conservative* filter — it may say "keep" for an event the projection
 * then drops, but it must never say "drop" for one the projection would keep.
 *
 *  - **A non-ISO instant.** `parseInstant` accepts anything `Date.parse` does,
 *    including `"Aug 12, 2026"`, which does not sort. Shape-check first; keep
 *    anything that fails.
 *  - **A recurring master.** Its own `end` says nothing about where its
 *    occurrences land. Expansion decides; this filter stands aside.
 *  - **A backwards event** (`end < start`). The projection deliberately still
 *    draws those (an all-day span always covers its start day), so the window
 *    test uses whichever of the two is later.
 *
 * ## The slack
 *
 * Bounds are widened by {@link WINDOW_SLACK_DAYS} days at each end, because the
 * string carries the *authored* offset while the columns are drawn in the
 * *display* zone, and those can disagree by up to 26 hours (UTC-12 to UTC+14).
 * Two days covers that with room to spare, and `projectEvents` already asks for
 * one day of slack of its own for multi-day spans.
 */

import type { CalEvent, Instant } from "./calendar-types";

/**
 * Days of slack at each end of the window. Must exceed the largest possible
 * disagreement between the authored offset and the display zone (26h), plus
 * the one day of span slack the projection already wants.
 */
export const WINDOW_SLACK_DAYS = 2;

/** Half-open `[lo, hi)` bound pair, as `"YYYY-MM-DD"` day keys. */
export interface EventWindow {
  /** first day an event may touch */
  lo: string;
  /** first day it may NOT touch — exclusive */
  hi: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

const dayKey = (d: Date, offsetDays: number): string => {
  const out = new Date(d);
  out.setDate(out.getDate() + offsetDays);
  return `${out.getFullYear()}-${pad2(out.getMonth() + 1)}-${pad2(out.getDate())}`;
};

/**
 * The comparison window for a view running from `first` to `last` (inclusive
 * local days), widened by {@link WINDOW_SLACK_DAYS} at each end.
 */
export function eventWindow(
  first: Date,
  last: Date,
  slackDays: number = WINDOW_SLACK_DAYS,
): EventWindow {
  return {
    lo: dayKey(first, -slackDays),
    // exclusive, so the last acceptable day is `last + slack`
    hi: dayKey(last, slackDays + 1),
  };
}

/**
 * Does this instant sort? `"2026-08-12T09:00:00+01:00"` and `"2026-08-12"` do;
 * `"Aug 12, 2026"` does not, and neither does anything shorter than a date.
 *
 * Checked by character code rather than by regex: this runs once per event per
 * projection, i.e. 100k times at the top scale, and a regex `test` here is
 * measurably slower than eight `charCodeAt`s.
 */
export function isSortableInstant(s: Instant): boolean {
  if (s.length < 10) return false;
  // fully unrolled and allocation-free: at 50k events this runs 100k times per
  // projection, and even a `for…of` over a literal array of indices allocates
  // that array every call
  return (
    digit(s, 0) &&
    digit(s, 1) &&
    digit(s, 2) &&
    digit(s, 3) &&
    s.charCodeAt(4) === 45 /* - */ &&
    digit(s, 5) &&
    digit(s, 6) &&
    s.charCodeAt(7) === 45 &&
    digit(s, 8) &&
    digit(s, 9)
  );
}

const digit = (s: string, i: number): boolean => {
  const c = s.charCodeAt(i);
  return c >= 48 && c <= 57;
};

/**
 * Can a series reach `window` at all — without expanding it?
 *
 * Expansion is the most expensive thing in the projection: it walks candidate
 * periods from `DTSTART` forward, so a weekly series anchored a year ago costs
 * ~52 iterations *per projection* even when it produces nothing visible. Two
 * facts about RFC 5545 make a large share of that skippable with no expansion
 * at all, and both are one-sided (they only ever prove ABSENCE):
 *
 *  - **No occurrence precedes `DTSTART`.** A series whose master starts after
 *    the window is entirely after it.
 *  - **No occurrence follows `UNTIL`.** A finished series — the common shape
 *    for anything historical — is entirely before the window.
 *
 * `COUNT` is deliberately NOT used: turning a count into a last date requires
 * walking the rule, which is the work being avoided. Anything unrecognised
 * falls through to `true` and gets expanded exactly as before.
 *
 * ## The `UNTIL` guard is doubly conditioned, on purpose
 *
 * Expansion is a *seam*: a host can register an engine, and the built-in one
 * degrades a rule it cannot parse to "a single occurrence at the master's own
 * start" rather than to an empty series. Either could put an occurrence
 * on-screen in spite of an `UNTIL` in the past. So the guard fires only when
 * the master's own start is *also* outside the window — at which point there
 * is nothing for either behaviour to draw.
 */
export function seriesMayOverlapWindow(
  rrule: string,
  start: Instant,
  { lo, hi }: EventWindow,
): boolean {
  const sortable = isSortableInstant(start);
  // occurrences never precede DTSTART
  if (sortable && start >= hi) return false;

  /* `UNTIL=20261212T235959Z` or `UNTIL=20261212` — RFC 5545 spells it without
     separators, so the eight date digits are re-punctuated into a day key
     rather than compared raw. It is UTC per the spec, which is another reason
     the window carries two days of slack. */
  if (sortable && start < lo) {
    const at = rrule.indexOf("UNTIL=");
    if (at >= 0) {
      const v = rrule.slice(at + 6, at + 14);
      if (v.length === 8 && isAllDigits(v)) {
        const untilKey = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
        if (untilKey < lo) return false;
      }
    }
  }
  return true;
}

const isAllDigits = (s: string): boolean => {
  for (let i = 0; i < s.length; i++) if (!digit(s, i)) return false;
  return true;
};

/**
 * Could this event possibly be drawn in `window`? Conservative — see the
 * header. `false` means the projection is guaranteed to drop it.
 */
export function mayOverlapWindow(
  e: Pick<CalEvent, "start" | "end"> & { rrule?: string },
  { lo, hi }: EventWindow,
): boolean {
  // a series' occurrences are wherever the rule puts them — the caller asks
  // `seriesMayOverlapWindow` instead, and only when it is really expanding
  if (e.rrule) return true;
  const { start, end } = e;
  if (!isSortableInstant(start) || !isSortableInstant(end)) return true;
  // a backwards event still covers its start day, so the later bound wins
  const latest = end > start ? end : start;
  if (latest < lo) return false;
  // `>=` because `hi` is exclusive and a date-only start can equal it exactly
  if (start >= hi) return false;
  return true;
}
