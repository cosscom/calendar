/**
 * grid-slot — the empty slot under a pointer on the time grid. One answer for
 * a click, a double-click, the hover preview, a right-click and a paste, so
 * what a host is shown is what it is handed.
 */

import type { KloqSettings } from "../lib/calendar-config";
import { slotAllowed, type Constraints } from "../lib/constraints";
import { snapCell } from "../lib/grid-defaults";
import { instantAt, instantPlus, parseInstant } from "../lib/instant";
import type { ViewDescriptor } from "../lib/view";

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

export type SlotStepKey =
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "Home"
  | "End";

/** A canvas's box for `gridCellAt`. Right to left, its first column is on the right. */
export interface GridBox {
  left: number;
  top: number;
  width: number;
  rtl?: boolean;
}

export const isRtl = (el: Element): boolean => getComputedStyle(el).direction === "rtl";

/** The box `gridCellAt` measures `canvas` by, with its direction. */
export function gridBox(canvas: HTMLElement): GridBox {
  const { left, top, width } = canvas.getBoundingClientRect();
  return { left, top, width, rtl: isRtl(canvas) };
}

/** How far `clientX` lies from the box's inline start. */
export function fromInlineStart(box: Pick<GridBox, "left" | "width" | "rtl">, clientX: number): number {
  return box.rtl ? box.left + box.width - clientX : clientX - box.left;
}

/** The column under `clientX`, counted from the inline start and clamped to the box. */
export function columnAt(box: Pick<GridBox, "left" | "width" | "rtl">, clientX: number, dayCount: number): number {
  return Math.max(0, Math.min(dayCount - 1, Math.floor((fromInlineStart(box, clientX) / box.width) * dayCount)));
}

/**
 * The column and snap cell under a point on a canvas `dayCount` columns wide.
 * The cell is the one the pointer is in, not the snap line it is nearest. `span`
 * is the room it must leave before the end of the day.
 */
export function gridCellAt(
  rect: GridBox,
  point: { clientX: number; clientY: number },
  dayCount: number,
  g: KloqSettings,
  span: number = g.defaultEventMinutes,
): GridCell {
  const col = columnAt(rect, point.clientX, dayCount);
  // `pxToMinutes` already restores the day-window offset; don't add `dayStartMin` again
  const startMin = Math.min(
    g.dayEndMin - span,
    Math.max(g.dayStartMin, snapCell(g.pxToMinutes(point.clientY - rect.top), g.snapMinutes)),
  );
  return { col, startMin };
}

/** The open slot at `(dayIndex, startMin)`, or `null` when `constraints` refuse it. */
export function gridSlotAt(
  view: ViewDescriptor,
  dayIndex: number,
  startMin: number,
  g: KloqSettings,
  constraints?: Constraints,
): GridSlot | null {
  if (dayIndex < 0 || dayIndex >= view.dayCount) return null;
  const endMin = startMin + g.defaultEventMinutes;
  if (startMin < g.dayStartMin || endMin > g.dayEndMin) return null;
  const start = instantAt(view, dayIndex, startMin, g.displayZone);
  const slot = {
    start: new Date(parseInstant(start)),
    end: new Date(parseInstant(instantPlus(start, g.defaultEventMinutes, g.displayZone))),
    allDay: false as const,
  };
  if (constraints && !slotAllowed(constraints, slot)) return null;
  return { slot, dayIndex, startMin, endMin };
}

function scanDay(
  view: ViewDescriptor,
  dayIndex: number,
  from: number,
  to: number,
  delta: number,
  g: KloqSettings,
  constraints?: Constraints,
): GridSlot | null {
  for (let min = from; delta > 0 ? min <= to : min >= to; min += delta) {
    const found = gridSlotAt(view, dayIndex, min, g, constraints);
    if (found) return found;
  }
  return null;
}

function closestOpenInDay(
  view: ViewDescriptor,
  dayIndex: number,
  targetMin: number,
  g: KloqSettings,
  constraints?: Constraints,
): GridSlot | null {
  const step = g.snapMinutes;
  const last = g.dayEndMin - g.defaultEventMinutes;
  const clamped = Math.max(g.dayStartMin, Math.min(last, targetMin));
  const exact = gridSlotAt(view, dayIndex, clamped, g, constraints);
  if (exact) return exact;
  const maxOffset = Math.max(clamped - g.dayStartMin, last - clamped);
  for (let offset = step; offset <= maxOffset; offset += step) {
    const earlier = gridSlotAt(view, dayIndex, clamped - offset, g, constraints);
    if (earlier) return earlier;
    const later = gridSlotAt(view, dayIndex, clamped + offset, g, constraints);
    if (later) return later;
  }
  return null;
}

/** First open slot in reading order across the visible days, or `null` when every cell is refused. */
export function firstOpenSlot(
  view: ViewDescriptor,
  g: KloqSettings,
  constraints?: Constraints,
): GridSlot | null {
  const last = g.dayEndMin - g.defaultEventMinutes;
  for (let day = 0; day < view.dayCount; day++) {
    const found = scanDay(view, day, g.dayStartMin, last, g.snapMinutes, g, constraints);
    if (found) return found;
  }
  return null;
}

/** Next open slot from `current` in the direction of `key`, or `null` at the boundary. */
export function stepOpenSlot(
  current: GridSlot,
  key: SlotStepKey,
  view: ViewDescriptor,
  g: KloqSettings,
  constraints?: Constraints,
): GridSlot | null {
  const step = g.snapMinutes;
  const last = g.dayEndMin - g.defaultEventMinutes;
  if (key === "ArrowDown") {
    return scanDay(view, current.dayIndex, current.startMin + step, last, step, g, constraints);
  }
  if (key === "ArrowUp") {
    return scanDay(
      view,
      current.dayIndex,
      current.startMin - step,
      g.dayStartMin,
      -step,
      g,
      constraints,
    );
  }
  if (key === "Home") {
    return scanDay(view, current.dayIndex, g.dayStartMin, last, step, g, constraints);
  }
  if (key === "End") {
    return scanDay(view, current.dayIndex, last, g.dayStartMin, -step, g, constraints);
  }
  const dir = key === "ArrowRight" ? 1 : -1;
  for (let day = current.dayIndex + dir; day >= 0 && day < view.dayCount; day += dir) {
    const found = closestOpenInDay(view, day, current.startMin, g, constraints);
    if (found) return found;
  }
  return null;
}
