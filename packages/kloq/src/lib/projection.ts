/** The instant → column projection. Pure; called from one `useMemo`, never from the rAF drag loop. */

import {
  asPlacementId,
  DEFAULT_EVENT_COLOR,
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
  segmentKey,
  type ExpandRecurrenceFn,
  type Occurrence,
} from "./recurrence";
import {
  eventWindow,
  mayOverlapWindow,
  seriesMayOverlapWindow,
} from "./event-window";
import { MS_PER_DAY, MINUTES_PER_DAY } from "./date-math";

/** A `PlacedEvent` that knows which occurrence of a series it is; `occurrence` is absent for plain events. */
export interface PlacedOccurrence extends PlacedEvent {
  /** this instance's own instants — the master's, for a plain event */
  start: Instant;
  end: Instant;
  /** the store event this placement belongs to — always the master */
  source: CalEvent;
  /** absent when the event has no rule (or none we could expand) */
  occurrence?: Occurrence;
  truncated?: boolean;
}

export interface Projection {
  all: PlacedOccurrence[];
  /** a STABLE array; the engine reads it every rAF */
  timed: PlacedOccurrence[];
  allDay: PlacedOccurrence[];
}

/** The visible slice of the day in absolute minutes from midnight; defaults to the whole day. */
export interface DayBounds {
  dayStartMin?: number;
  dayEndMin?: number;
  /** Recurrence expansion: omit for the registered engine, `false` to place every master once. */
  expand?: ExpandRecurrenceFn | false;
  /** The zone the columns are drawn in; omit for the browser's own. */
  timeZone?: string;
}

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
  // rounded so DST days still count as one day; may be outside the view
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
    // a date-only instant is a calendar day: the display zone must not shift it
    const startIsDateOnly = isDateOnly(start);
    const startDate = startIsDateOnly
      ? new Date(startMs)
      : displayDate(startMs, tz);
    const baseId = occurrence
      ? occurrenceKey(e.id, occurrence.start)
      : asPlacementId(e.id);

    if (e.allDay) {
      const startCol = columnOf(startDate);
      // all-day `end` is exclusive; a backwards or equal one still covers its start day
      const endColExclusive = Math.max(startCol + 1, columnOf(new Date(endMs)));
      const lo = Math.max(0, startCol);
      const hiExclusive = Math.min(view.dayCount, endColExclusive);
      if (hiExclusive <= lo) return;
      const placed: PlacedOccurrence = {
        ...e,
        id: baseId,
        color: e.color ?? DEFAULT_EVENT_COLOR,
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
      all.push(placed);
    } else {
      const startCol = columnOf(startDate);
      if (startCol >= view.dayCount) return;
      /* The other edge used to be `startCol < 0 → return`, which is no longer
         true: a span beginning the night before the view still shows its
         second segment. But dropping the shortcut entirely made every event in
         the prefilter's two days of left slack pay for the full wall-clock
         arithmetic below — measurably, on the week view, where four of the
         eleven candidate days are out of view.

         So the shortcut is restored in the one cheap form that is still sound.
         The last segment sits in the END's column (or one before it, when the
         end lands exactly on a midnight), so `endCol < 0` proves no segment is
         visible. It costs one `columnOf` on a `Date` the code below builds
         anyway, and it is only asked when the start is already off the left —
         a BACKWARDS event (`end < start`) can have a negative end column with
         its start in view, and must not be dropped. */
      const endDate = displayDate(endMs, tz);
      if (startCol < 0 && columnOf(endDate) < 0) return;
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
      const rawEnd = Math.max(
        rawStart,
        rawStart +
          daysBetween(wallStart, endDate) * MINUTES_PER_DAY +
          minutesOfDate(endDate) -
          minutesOfDate(wallStart),
      );
      /* ── the split ──────────────────────────────────────────────────
         `rawStart`/`rawEnd` are wall-clock minutes in the START DAY's
         coordinates, so segment `k` is the slice `[k·1440, (k+1)·1440)`.
         Working in wall-clock minutes rather than elapsed ms is what makes a
         23- or 25-hour DST night come out right: each segment is exactly the
         part of the event that day's grid can draw, whatever the day's real
         duration is.

         `n` counts the days the event's own span touches, NOT the ones this
         view can see — so an id is the same string whichever week you are
         looking at, and `i < n - 1` means "continues past midnight" rather
         than "ran off the edge of the view". An end landing exactly on a
         midnight belongs to the day before it: 23:00→24:00 is one segment. */
      const n = rawEnd > rawStart ? Math.ceil(rawEnd / MINUTES_PER_DAY) : 1;
      if (startCol + n - 1 < 0) return;

      for (let i = 0; i < n; i += 1) {
        const col = startCol + i;
        if (col < 0) continue;
        if (col >= view.dayCount) break;
        const segStart = i === 0 ? rawStart : 0;
        const segEnd = Math.min(rawEnd - i * MINUTES_PER_DAY, MINUTES_PER_DAY);
        // segments outside a clipped day range are dropped; a zero-length event at the top edge survives
        if (segStart >= dayEndMin) continue;
        if (segEnd <= dayStartMin && segEnd > segStart) continue;
        const startMin = Math.max(dayStartMin, segStart);
        const endMin = Math.max(startMin, Math.min(dayEndMin, segEnd));
        const placed: PlacedOccurrence = {
          ...e,
          id: segmentKey(baseId, i, n),
          color: e.color ?? DEFAULT_EVENT_COLOR,
          start,
          end,
          allDay: false,
          dayIndex: col,
          endDayIndex: col,
          startMin,
          endMin,
          segment: { i, n },
          source: e,
          occurrence,
          truncated,
        };
        timed.push(placed);
        all.push(placed);
      }
    }
  };

  /* The window prefilter. A real store holds years of events and a view shows
     days of them, so the common case for this loop is "not on screen" — and
     `place` costs two `Date.parse`es, two proxy `Date`s and an object spread
     before it works that out. `mayOverlapWindow` is two string comparisons and
     is conservative: it never drops anything `place` would have kept.
     See `lib/event-window.ts`. */
  const visible = eventWindow(first, view.days[view.days.length - 1]);

  for (const e of events) {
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
