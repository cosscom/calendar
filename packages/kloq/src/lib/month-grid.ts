/**
 * month-grid — packing a month's events into 6×7 cells.
 *
 * The month view reuses the ordinary projection: `resolveView("month", …)`
 * hands back 42 consecutive columns, `projectEvents` places everything into
 * them, and this module turns those column placements into chips with a row
 * (`slot`) inside each cell. Nothing here touches the DOM, so the packing —
 * which is the part that actually goes wrong — is unit-testable.
 *
 * Three rules:
 *
 *  - **A multi-day event is one bar, not one chip per day.** It's placed at
 *    the same slot across every column it covers *within a week row*, and
 *    re-placed independently in the next row (which is why a span crossing a
 *    Sunday can change height). `continuesBefore`/`continuesAfter` are what
 *    the renderer squares the ends off with.
 *  - **Longest-and-earliest first.** All-day spans reserve their slots before
 *    timed events fill in around them; otherwise a 5-day bar can't find a
 *    contiguous row and shreds into overflow while single chips sit above it.
 *  - **`+N more` costs a row.** When a day has hidden events, the chip in the
 *    day's last slot is demoted so the overflow control has somewhere to
 *    live. Demoting frees a whole bar (it can't half-disappear), which can
 *    push a neighbouring day into overflow, so the pass runs to a fixed
 *    point.
 */

import {
  continuesAfter,
  continuesBefore,
  type PlacedEvent,
} from "./calendar-types";

export interface MonthChip {
  event: PlacedEvent;
  /** week row, `Math.floor(dayIndex / 7)` */
  week: number;
  /** first column of this row segment, 0–6 */
  startCol: number;
  /** last column of this row segment, inclusive, 0–6 */
  endCol: number;
  /** first visible day index this segment covers (0-based over the whole grid) */
  startDay: number;
  /** last visible day index, inclusive */
  endDay: number;
  /** stacking row within the cell */
  slot: number;
  /** the event began before this segment — square off the leading edge */
  continuesBefore: boolean;
  /** the event runs past this segment — square off the trailing edge */
  continuesAfter: boolean;
}

export interface MonthLayout {
  /** every bar to draw, in assignment order */
  chips: MonthChip[];
  /** per day index: how many of its events have no chip */
  overflow: number[];
  /** per day index: every event on that day, in display order */
  byDay: PlacedEvent[][];
}

/**
 * Display order within a day: all-day banners first, then chronological,
 * then by title so the order is stable frame to frame (two events at 09:00
 * must not swap places on re-render).
 */
export function compareForDay(a: PlacedEvent, b: PlacedEvent): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  const t = (a.title || "").localeCompare(b.title || "");
  return t !== 0 ? t : a.id.localeCompare(b.id);
}

/**
 * Slot-assignment order: widest span first (a bar needs contiguous room),
 * then earliest column, then the day order above. Sorting a copy — the
 * projection's arrays are shared with the drag engine.
 */
function compareForPacking(a: PlacedEvent, b: PlacedEvent): number {
  const wa = a.endDayIndex - a.dayIndex;
  const wb = b.endDayIndex - b.dayIndex;
  if (wa !== wb) return wb - wa;
  if (a.dayIndex !== b.dayIndex) return a.dayIndex - b.dayIndex;
  return compareForDay(a, b);
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

export interface MonthLayoutOptions {
  /** columns in the grid — 42 for a normal month */
  dayCount: number;
  /** chip rows a cell can show before `+N more` takes over */
  slots: number;
}

export function layoutMonth(
  events: readonly PlacedEvent[],
  { dayCount, slots }: MonthLayoutOptions,
): MonthLayout {
  const byDay: PlacedEvent[][] = Array.from({ length: dayCount }, () => []);
  const overflow = new Array<number>(dayCount).fill(0);
  if (dayCount <= 0) return { chips: [], overflow: [], byDay: [] };

  /** clipped [start, end] day span of an event, or null if it's off-grid */
  const spanOf = (e: PlacedEvent): [number, number] | null => {
    const lo = clamp(e.dayIndex, 0, dayCount - 1);
    const hi = clamp(Math.max(e.dayIndex, e.endDayIndex), 0, dayCount - 1);
    if (e.endDayIndex < 0 || e.dayIndex > dayCount - 1) return null;
    return [lo, hi];
  };

  for (const e of events) {
    const span = spanOf(e);
    if (!span) continue;
    for (let d = span[0]; d <= span[1]; d++) byDay[d].push(e);
  }
  for (const list of byDay) list.sort(compareForDay);

  const chips: MonthChip[] = [];
  if (slots > 0) {
    // taken[day][slot]
    const taken = Array.from({ length: dayCount }, () =>
      new Array<boolean>(slots).fill(false),
    );
    for (const e of [...events].sort(compareForPacking)) {
      const span = spanOf(e);
      if (!span) continue;
      const [lo, hi] = span;
      for (let week = Math.floor(lo / 7); week <= Math.floor(hi / 7); week++) {
        const s = Math.max(lo, week * 7);
        const t = Math.min(hi, week * 7 + 6, dayCount - 1);
        if (s > t) continue;
        let slot = -1;
        for (let k = 0; k < slots && slot < 0; k++) {
          let free = true;
          for (let d = s; d <= t && free; d++) free = !taken[d][k];
          if (free) slot = k;
        }
        if (slot < 0) continue; // no contiguous room — falls to overflow
        for (let d = s; d <= t; d++) taken[d][slot] = true;
        chips.push({
          event: e,
          week,
          startCol: s % 7,
          endCol: t % 7,
          startDay: s,
          endDay: t,
          slot,
          /* Two ways a bar can be cut, and they compose: the SPAN can run
             past this week row (an all-day event), and the EVENT can run past
             midnight into a further placement (a timed one — `segment`). Both
             mean "square this edge off". */
          continuesBefore: e.dayIndex < s || continuesBefore(e),
          continuesAfter:
            Math.max(e.dayIndex, e.endDayIndex) > t || continuesAfter(e),
        });
      }
    }
  }

  /* ── make room for `+N more` ─────────────────────────────────────────
     A day that is hiding something needs its last slot for the overflow
     control. Demoting a bar frees it everywhere at once, which can tip a
     neighbouring day into overflow, so this runs until it stops changing.
     Bounded by the chip count: every pass removes exactly one chip. */
  const coveredCounts = () => {
    const covered = new Array<number>(dayCount).fill(0);
    for (const c of chips)
      for (let d = c.startDay; d <= c.endDay; d++) covered[d]++;
    return covered;
  };

  for (let guard = chips.length; guard >= 0; guard--) {
    const covered = coveredCounts();
    let removed = false;
    for (let d = 0; d < dayCount && !removed; d++) {
      if (byDay[d].length <= covered[d]) continue;
      const i = chips.findIndex(
        (c) => c.slot === slots - 1 && c.startDay <= d && d <= c.endDay,
      );
      if (i < 0) continue;
      chips.splice(i, 1);
      removed = true;
    }
    if (!removed) break;
  }

  const covered = coveredCounts();
  for (let d = 0; d < dayCount; d++)
    overflow[d] = Math.max(0, byDay[d].length - covered[d]);

  return { chips, overflow, byDay };
}

/**
 * Events hidden on `day`, in display order — what the `+N more` control
 * opens. Derived rather than stored so it can never disagree with `chips`.
 */
export function hiddenOn(layout: MonthLayout, day: number): PlacedEvent[] {
  const shown = new Set<string>();
  for (const c of layout.chips)
    if (c.startDay <= day && day <= c.endDay) shown.add(c.event.id);
  return (layout.byDay[day] ?? []).filter((e) => !shown.has(e.id));
}
