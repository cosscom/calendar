/**
 * agenda — a chronological list, grouped by day.
 *
 * The schedule view is the simplest surface in the calendar and the most
 * useful one on a phone: no geometry, no overlap, just "what's next". Its
 * only real decisions are which days to show and in what order events sit
 * inside a day, so both live here where they can be tested.
 *
 *  - **Empty days are dropped.** A schedule that lists twenty blank
 *    Wednesdays is a worse schedule. `firstDay`/`lastDay` on the result let
 *    the renderer still say what range it searched.
 *  - **A multi-day event appears on every day it covers.** That's the point
 *    of an agenda — "am I on holiday on Thursday" has to be answerable by
 *    looking at Thursday. `continues` marks the repeats so they can be
 *    labelled "continues" rather than read as five separate holidays.
 */

import { compareForDay } from "./month-grid";
import {
  continuesAfter,
  continuesBefore,
  type PlacedEvent,
  type ViewDescriptor,
} from "./calendar-types";

export interface AgendaEntry {
  event: PlacedEvent;
  /** this day is not the event's first — it began before this row */
  continuesBefore: boolean;
  /** the event runs past this day */
  continuesAfter: boolean;
  /**
   * This row is the SAME placement id rendered on a later day — a multi-day
   * all-day span. It must not register a node or take a tab stop; the first
   * row already did. A cross-midnight timed event is NOT a repeat: its days
   * are distinct placements with distinct ids.
   */
  repeat: boolean;
}

export interface AgendaDay {
  /** visible column index this day sits at */
  dayIndex: number;
  date: Date;
  /** `view.namesLong[dayIndex]` — never a canonical weekday name */
  nameLong: string;
  isToday: boolean;
  entries: AgendaEntry[];
}

export interface Agenda {
  /** days that have at least one event, in order; empty days are omitted */
  days: AgendaDay[];
  /** how many days in the range had nothing on them */
  emptyDays: number;
  /** the searched range, so the UI can name it even when it's all empty */
  firstDay?: Date;
  lastDay?: Date;
}

export function groupAgenda(
  events: readonly PlacedEvent[],
  view: Pick<ViewDescriptor, "days" | "dayCount" | "namesLong" | "todayIndex">,
): Agenda {
  const dayCount = Math.min(view.dayCount, view.days.length);
  if (dayCount <= 0) return { days: [], emptyDays: 0 };

  const buckets: PlacedEvent[][] = Array.from({ length: dayCount }, () => []);
  for (const e of events) {
    const lo = Math.max(0, e.dayIndex);
    const hi = Math.min(dayCount - 1, Math.max(e.dayIndex, e.endDayIndex));
    if (hi < lo) continue;
    for (let d = lo; d <= hi; d++) buckets[d].push(e);
  }

  const days: AgendaDay[] = [];
  let emptyDays = 0;
  for (let d = 0; d < dayCount; d++) {
    if (!buckets[d].length) {
      emptyDays++;
      continue;
    }
    buckets[d].sort(compareForDay);
    days.push({
      dayIndex: d,
      date: view.days[d],
      nameLong: view.namesLong[d] ?? "",
      isToday: d === view.todayIndex,
      entries: buckets[d].map((event) => ({
        event,
        // an all-day span reaching back past this day, OR a timed event whose
        // previous midnight-segment is a separate placement — both continue
        continuesBefore: event.dayIndex < d || continuesBefore(event),
        continuesAfter:
          Math.max(event.dayIndex, event.endDayIndex) > d ||
          continuesAfter(event),
        // …but only the first of the SAME id is the one that owns the node
        // registry entry and the tab stop. Segments have distinct ids, so
        // each of them owns its own.
        repeat: event.dayIndex < d,
      })),
    });
  }

  return {
    days,
    emptyDays,
    firstDay: view.days[0],
    lastDay: view.days[dayCount - 1],
  };
}
