/**
 * grid-slot — the empty slot under a pointer on the time grid. One answer for
 * a click, a double-click, the hover preview, a right-click and a paste, so
 * what a host is shown is what it is handed.
 */

import type { KloqSettings } from "../lib/calendar-config";
import { snapCell } from "../lib/grid-defaults";

export interface GridCell {
  col: number;
  startMin: number;
}

/** A timed slot on the grid: its instants, and where it sits in column space. */
export interface GridSlot {
  slot: { start: Date; end: Date; allDay: false };
  dayIndex: number;
  startMin: number;
  endMin: number;
}

/**
 * The column and snap cell under a point on a canvas `dayCount` columns wide.
 * The cell is the one the pointer is in, not the snap line it is nearest. `span`
 * is the room it must leave before the end of the day.
 */
export function gridCellAt(
  rect: { left: number; top: number; width: number },
  point: { clientX: number; clientY: number },
  dayCount: number,
  g: KloqSettings,
  span: number = g.defaultEventMinutes,
): GridCell {
  const col = Math.max(
    0,
    Math.min(dayCount - 1, Math.floor(((point.clientX - rect.left) / rect.width) * dayCount)),
  );
  // `pxToMinutes` already restores the day-window offset; don't add `dayStartMin` again
  const startMin = Math.min(
    g.dayEndMin - span,
    Math.max(g.dayStartMin, snapCell(g.pxToMinutes(point.clientY - rect.top), g.snapMinutes)),
  );
  return { col, startMin };
}
