/**
 * The instant → column projection: the one place store events become
 * `PlacedEvent`s.
 *
 * The store keeps real instants. The engine, the grid, the lane, the panel
 * and the keyboard layer all work in visible-column space. This function is
 * the boundary, and it is pure so it can be tested without rendering — but it
 * has exactly ONE caller, a `useMemo` in `calendar-app`. Nothing in the drag
 * engine may call it: `alignCandidates` and `moveTargets` run inside the rAF
 * loop and must keep reading precomputed numbers.
 *
 * Three rules live here and nowhere else:
 *
 *  - **All-day `end` is exclusive.** Every lane surface below this point is
 *    inclusive, so the conversion is `endDayIndex = endColExclusive - 1`.
 *    Its only counterpart is `dateOnlyAfter` on the commit side. A `+1` or
 *    `-1` anywhere else gives intermittently one-day-too-long chips.
 *  - **Cross-midnight timed events CLAMP to their start day**, `endMin`
 *    capped at 24:00. Splitting one event into two placements is what
 *    `PlacedEvent.segment` is reserved for; until then a placement is always
 *    the whole event and `segment` is `{ i: 0, n: 1 }`.
 *  - **Anything that doesn't overlap the view is dropped**, as is anything
 *    whose instants don't parse. A calendar can hold events for any date;
 *    only the visible ones are placed.
 *
 * ## Recurrence (PLAN.md 11b)
 *
 * A recurring master is placed once per OCCURRENCE, not once. Expansion is a
 * seam — `lib/recurrence.ts`, or whatever a host registered — and the only
 * thing this file adds is identity:
 *
 *  - `PlacedEvent.id` on an instance is `${masterId}#${occurrenceStart}`.
 *    That id is what the React key, `data-cal-event`, the node registry, the
 *    FLIP view-switch snapshot and the overlap layout map are all keyed by,
 *    and twelve instances of one master would collide in every one of them.
 *  - An event with NO rule keeps its bare id, byte for byte. Nothing that
 *    works today changes; the compound form appears exactly where the
 *    collision would have been.
 *  - `source` stays the MASTER store event. Every `store.get/update/remove`
 *    call handed a placement id must therefore go through `masterIdOf` (or
 *    read `placed.source.id`) — see `PlacedOccurrence`.
 */

import {
  displayDate,
  isDateOnly,
  DAY_END_HOUR,
  daysBetween,
  minutesOfDate,
  parseInstant,
  startOfLocalDay,
  type CalEvent,
  type Instant,
  type PlacedEvent,
  type ViewDescriptor,
} from "./calendar-types";
import {
  getRecurrenceEngine,
  occurrenceKey,
  type ExpandRecurrenceFn,
  type Occurrence,
} from "./recurrence";
import {
  eventWindow,
  mayOverlapWindow,
  seriesMayOverlapWindow,
} from "./event-window";

/**
 * A placement that knows which occurrence of a series it is.
 *
 * Structurally a `PlacedEvent` — every existing surface consumes it unchanged
 * — with the instance identity added. `occurrence` is absent for a plain
 * event, which is the same signal as `id === source.id`.
 *
 * It is declared HERE rather than on `PlacedEvent` because `calendar-types.ts`
 * is owned elsewhere; folding these two fields into `PlacedEvent` is the right
 * end state and is noted in the report.
 */
export interface PlacedOccurrence extends PlacedEvent {
  /**
   * This instance's own instants — the master's, for a plain event. Declared
   * because a placement has always CARRIED them (`{ ...e }`) without saying
   * so, and an instance is the one case where they differ from `source`.
   */
  start: Instant;
  end: Instant;
  /** the store event this placement belongs to — always the master */
  source: CalEvent;
  /** absent when the event has no rule (or none we could expand) */
  occurrence?: Occurrence;
  /** the series produced more instances than the expansion would return */
  truncated?: boolean;
}

export interface Projection {
  /** every placed event, in store order */
  all: PlacedOccurrence[];
  /** grid events only — a STABLE array; the engine reads it every rAF */
  timed: PlacedOccurrence[];
  /** lane events only */
  allDay: PlacedOccurrence[];
}

/**
 * The visible slice of the day, in absolute minutes from midnight. Defaults
 * to the whole day, which is what every caller got before `dayStartHour`/
 * `dayEndHour` existed.
 */
export interface DayBounds {
  dayStartMin?: number;
  dayEndMin?: number;
  /**
   * Recurrence expansion. Omit for the registered engine (or the built-in);
   * pass `false` to place every master exactly once, which is what the
   * calendar did before expansion existed and what a host that hands us
   * PRE-EXPANDED instances wants.
   */
  expand?: ExpandRecurrenceFn | false;
  /**
   * The zone the columns are drawn in. Omit for the browser's own — which is
   * the only case where a `Date`'s local getters already read the right
   * clock, and why the default path constructs no proxy at all.
   */
  timeZone?: string;
}

/** One day of slack each side, so a span that starts off-screen still shows. */
const MS_PER_DAY = 86_400_000;

export function projectEvents(
  events: readonly CalEvent[],
  view: Pick<ViewDescriptor, "days" | "dayCount">,
  bounds: DayBounds = {},
): Projection {
  const dayStartMin = bounds.dayStartMin ?? 0;
  const dayEndMin = bounds.dayEndMin ?? DAY_END_HOUR * 60;
  const all: PlacedOccurrence[] = [];
  const timed: PlacedOccurrence[] = [];
  const allDay: PlacedOccurrence[] = [];
  if (!view.days.length) return { all, timed, allDay };

  const first = startOfLocalDay(view.days[0]);
  /* `daysBetween(first, d)` re-derives `startOfLocalDay(first)` — a Date
     allocation and a `setHours` — on every call, and it is called two to three
     times per placed event. The left-hand side is a loop invariant, so hoist
     it and keep only the right-hand `startOfLocalDay`. Same rounding, so DST
     days still count as one day. */
  const firstMs = first.getTime();
  /** Column an instant's local day falls in — may be outside the view. */
  const columnOf = (d: Date) =>
    Math.round((startOfLocalDay(d).getTime() - firstMs) / MS_PER_DAY);

  const expand = bounds.expand ?? getRecurrenceEngine();
  const tz = bounds.timeZone;
  /* The window the expansion is asked about, one day wider than the view at
     both ends. The placement math below still decides what is actually drawn,
     so the slack only ever ADDS candidates it then drops — but without it a
     multi-day span or a cross-midnight instance that begins before the first
     column would never be offered at all. */
  const range = {
    start: new Date(first.getTime() - MS_PER_DAY),
    end: new Date(
      startOfLocalDay(view.days[view.days.length - 1]).getTime() + 2 * MS_PER_DAY,
    ),
  };

  /**
   * Place ONE instance. `e` is the master (identity, colour, everything the
   * renderer reads); `start`/`end` are this instance's own instants, which for
   * a non-recurring event are the master's.
   */
  const place = (
    e: CalEvent,
    start: string,
    end: string,
    occurrence?: Occurrence,
    truncated?: boolean,
  ) => {
    const startMs = parseInstant(start);
    const endMs = parseInstant(end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return;
    // A date-only instant IS a calendar day: it has no clock reading to
    // re-express, so a display zone must not shift it. Only timed events are
    // projected through the zone.
    const startIsDateOnly = isDateOnly(start);
    const startDate = startIsDateOnly
      ? new Date(startMs)
      : displayDate(startMs, tz);
    // An instance's identity is its own — see the header. A rule-free event
    // keeps its bare id, so nothing about today's calendar changes.
    const id = occurrence ? occurrenceKey(e.id, occurrence.start) : e.id;
    let placed: PlacedOccurrence;

    if (e.allDay) {
      const startCol = columnOf(startDate);
      // exclusive end; a backwards or equal one still covers its start day
      const endColExclusive = Math.max(startCol + 1, columnOf(new Date(endMs)));
      // range-intersect against the visible columns
      const lo = Math.max(0, startCol);
      const hiExclusive = Math.min(view.dayCount, endColExclusive);
      if (hiExclusive <= lo) return; // no overlap with this view
      placed = {
        ...e,
        id,
        start,
        end,
        allDay: true,
        dayIndex: lo,
        endDayIndex: hiExclusive - 1,
        startMin: 0,
        endMin: 0,
        segment: { i: 0, n: 1 },
        source: e,
        occurrence,
        truncated,
      };
      allDay.push(placed);
    } else {
      const col = columnOf(startDate);
      if (col < 0 || col >= view.dayCount) return;
      const rawStart = minutesOfDate(startDate);
      /* Inlined `wallMinutesBetween(start, end, tz)`. Identical arithmetic —
         wall-clock days × 1440 plus the minute remainder, NOT elapsed ms, so a
         1h meeting across a spring-forward boundary stays 1h — but it reuses
         the two parses and the display-zone proxy we have already built. The
         call would redo `parseInstant` twice and `displayDate(start)` once,
         and with a display zone that proxy is an `Intl.formatToParts`, which
         is the most expensive thing in this function by an order of magnitude.

         `wallStart` is `startDate` in every case except a date-only instant on
         a NON-all-day event (malformed, but reachable), where the two disagree
         about the zone — so the rare branch keeps the old meaning exactly. */
      const wallStart = startIsDateOnly ? displayDate(startMs, tz) : startDate;
      const endDate = displayDate(endMs, tz);
      const rawEnd = Math.max(
        rawStart,
        rawStart +
          daysBetween(wallStart, endDate) * 1440 +
          minutesOfDate(endDate) -
          minutesOfDate(wallStart),
      );
      // A CLIPPED day range (7am–8pm) drops what it can't draw rather than
      // placing it off-canvas: an event wholly before or after the window
      // isn't in this view at all. A zero-length event exactly at the top
      // edge survives — it's on the boundary, not outside it.
      if (rawStart >= dayEndMin) return;
      if (rawEnd <= dayStartMin && rawEnd > rawStart) return;
      // partial overlaps clamp to the window; at the 0–24 default this is
      // the identity, minus the cross-midnight cap that was always here
      const startMin = Math.max(dayStartMin, rawStart);
      const endMin = Math.max(startMin, Math.min(dayEndMin, rawEnd));
      placed = {
        ...e,
        id,
        start,
        end,
        allDay: false,
        dayIndex: col,
        // required, and equal to dayIndex: a placement occupies one column,
        // so nothing downstream has to ask whether it's set
        endDayIndex: col,
        startMin,
        endMin,
        segment: { i: 0, n: 1 },
        source: e,
        occurrence,
        truncated,
      };
      timed.push(placed);
    }
    all.push(placed);
  };

  /* The window prefilter. A real store holds years of events and a view shows
     days of them, so the common case for this loop is "not on screen" — and
     `place` costs two `Date.parse`es, two proxy `Date`s and an object spread
     before it works that out. `mayOverlapWindow` is two string comparisons and
     is conservative: it never drops anything `place` would have kept.
     See `lib/event-window.ts`. */
  const visible = eventWindow(first, view.days[view.days.length - 1]);

  for (const e of events) {
    // No rule is the overwhelmingly common case and it must stay free: no
    // expansion call, no occurrence object, no compound id.
    if (!e.rrule || expand === false) {
      if (!mayOverlapWindow(e, visible)) continue;
      place(e, e.start, e.end);
      continue;
    }
    /* Expansion is the most expensive call in this loop — it walks candidate
       periods from DTSTART — and a store full of series that ended, or that
       have not begun, produces nothing for all of it. Two one-sided RFC 5545
       facts skip those without expanding. See `seriesMayOverlapWindow`. */
    if (!seriesMayOverlapWindow(e.rrule, e.start, visible)) continue;
    const { occurrences, truncated } = expand(e, range);
    for (const occ of occurrences) place(e, occ.start, occ.end, occ, truncated);
  }
  return { all, timed, allDay };
}
