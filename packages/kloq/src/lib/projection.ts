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
 */

import {
  DAY_END_HOUR,
  daysBetween,
  minutesOfDate,
  parseInstant,
  startOfLocalDay,
  wallMinutesBetween,
  type CalEvent,
  type PlacedEvent,
  type ViewDescriptor,
} from "./calendar-types";

export interface Projection {
  /** every placed event, in store order */
  all: PlacedEvent[];
  /** grid events only — a STABLE array; the engine reads it every rAF */
  timed: PlacedEvent[];
  /** lane events only */
  allDay: PlacedEvent[];
}

/**
 * The visible slice of the day, in absolute minutes from midnight. Defaults
 * to the whole day, which is what every caller got before `dayStartHour`/
 * `dayEndHour` existed.
 */
export interface DayBounds {
  dayStartMin?: number;
  dayEndMin?: number;
}

export function projectEvents(
  events: readonly CalEvent[],
  view: Pick<ViewDescriptor, "days" | "dayCount">,
  bounds: DayBounds = {},
): Projection {
  const dayStartMin = bounds.dayStartMin ?? 0;
  const dayEndMin = bounds.dayEndMin ?? DAY_END_HOUR * 60;
  const all: PlacedEvent[] = [];
  const timed: PlacedEvent[] = [];
  const allDay: PlacedEvent[] = [];
  if (!view.days.length) return { all, timed, allDay };

  const first = startOfLocalDay(view.days[0]);
  /** Column an instant's local day falls in — may be outside the view. */
  const columnOf = (d: Date) => daysBetween(first, d);

  for (const e of events) {
    const startMs = parseInstant(e.start);
    const endMs = parseInstant(e.end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    const start = new Date(startMs);
    let placed: PlacedEvent;

    if (e.allDay) {
      const startCol = columnOf(start);
      // exclusive end; a backwards or equal one still covers its start day
      const endColExclusive = Math.max(startCol + 1, columnOf(new Date(endMs)));
      // range-intersect against the visible columns
      const lo = Math.max(0, startCol);
      const hiExclusive = Math.min(view.dayCount, endColExclusive);
      if (hiExclusive <= lo) continue; // no overlap with this view
      placed = {
        ...e,
        allDay: true,
        dayIndex: lo,
        endDayIndex: hiExclusive - 1,
        startMin: 0,
        endMin: 0,
        segment: { i: 0, n: 1 },
        source: e,
      };
      allDay.push(placed);
    } else {
      const col = columnOf(start);
      if (col < 0 || col >= view.dayCount) continue;
      const rawStart = minutesOfDate(start);
      const rawEnd = Math.max(
        rawStart,
        rawStart + wallMinutesBetween(e.start, e.end),
      );
      // A CLIPPED day range (7am–8pm) drops what it can't draw rather than
      // placing it off-canvas: an event wholly before or after the window
      // isn't in this view at all. A zero-length event exactly at the top
      // edge survives — it's on the boundary, not outside it.
      if (rawStart >= dayEndMin) continue;
      if (rawEnd <= dayStartMin && rawEnd > rawStart) continue;
      // partial overlaps clamp to the window; at the 0–24 default this is
      // the identity, minus the cross-midnight cap that was always here
      const startMin = Math.max(dayStartMin, rawStart);
      const endMin = Math.max(startMin, Math.min(dayEndMin, rawEnd));
      placed = {
        ...e,
        allDay: false,
        dayIndex: col,
        // required, and equal to dayIndex: a placement occupies one column,
        // so nothing downstream has to ask whether it's set
        endDayIndex: col,
        startMin,
        endMin,
        segment: { i: 0, n: 1 },
        source: e,
      };
      timed.push(placed);
    }
    all.push(placed);
  }
  return { all, timed, allDay };
}
