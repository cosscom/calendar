/** Shared calendar domain types + grid constants. */

export interface CalEvent {
  id: string;
  title: string;
  description?: string;
  /** minutes from midnight, snapped (ignored when allDay) */
  startMin: number;
  endMin: number;
  /** day index within the visible week (0 = Monday) */
  dayIndex: number;
  /** all-day banner event — lives in the lane, not the grid */
  allDay?: boolean;
  /** inclusive last day of a multi-day span; defaults to dayIndex */
  endDayIndex?: number;
  /** palette key, resolved to coss theme tokens */
  color: "blue" | "violet" | "emerald" | "amber" | "rose";
}

/** Inclusive last day of an event's span. */
export const eventEndDay = (e: Pick<CalEvent, "dayIndex" | "endDayIndex">) =>
  Math.max(e.dayIndex, e.endDayIndex ?? e.dayIndex);

export const DAY_NAMES_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Thu – Fri" for a span, "Thursday"-style left to callers for single days. */
export function formatDaySpan(startDay: number, endDay: number): string {
  return startDay === endDay
    ? DAY_NAMES_SHORT[startDay]
    : `${DAY_NAMES_SHORT[startDay]} – ${DAY_NAMES_SHORT[endDay]}`;
}

/** Grid geometry — single source of truth for px↔time math. */
export const HOUR_HEIGHT = 64; // px per hour
export const DAY_START_HOUR = 0;
export const DAY_END_HOUR = 24;
export const SNAP_MIN = 15; // default snap
export const SNAP_FINE_MIN = 5; // with ⌥ held
export const MIN_EVENT_MIN = 15;
export const DRAG_THRESHOLD_PX = 4; // intent threshold before create/move engages

export const minutesToPx = (min: number) => (min / 60) * HOUR_HEIGHT;
export const pxToMinutes = (px: number) => (px / HOUR_HEIGHT) * 60;

export const snapMinutes = (min: number, step: number) =>
  Math.round(min / step) * step;

export const clampMinutes = (min: number) =>
  Math.max(DAY_START_HOUR * 60, Math.min(DAY_END_HOUR * 60, min));

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const period = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function formatRange(startMin: number, endMin: number): string {
  return `${formatMinutes(startMin)} – ${formatMinutes(endMin)}`;
}
