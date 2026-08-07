/** Shared calendar domain types + grid constants. */

/** RSVP state for an invitee. Absent is treated as "pending". */
export type AttendeeStatus = "accepted" | "declined" | "tentative" | "pending";

/**
 * One invitee. `email` is the identity — it's what dedupes a list and what
 * the ICS `ATTENDEE` property serialises as a `mailto:` value.
 */
export interface Attendee {
  email: string;
  name?: string;
  status?: AttendeeStatus;
  /** RFC 5545 `ROLE=OPT-PARTICIPANT` — presence is nice-to-have, not required */
  optional?: boolean;
}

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

  /* ── event model (all optional + additive; v1 payloads stay valid) ── */

  /** free-text place — a room, an address, "Zoom" */
  location?: string;
  /** video-call link; rendered as a Join affordance */
  meetingUrl?: string;
  /** invitees, in insertion order; `email` is the dedupe key */
  attendees?: Attendee[];
  /** free/busy. Absent means busy — the default a calendar assumes. */
  busy?: boolean;
  /** the event can't be edited, moved, resized or deleted from this UI */
  readOnly?: boolean;
  /** source calendar this event belongs to (multi-calendar; no UI yet) */
  calendarId?: string;
}

/** Busy unless explicitly marked free — absent `busy` is busy. */
export const isBusy = (e: Pick<CalEvent, "busy">) => e.busy !== false;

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

/* ────────────────────────────────────────────────────────────────────
   View descriptor — the single source of truth for what days are on
   screen. Everything that used to assume "7 columns, Monday first"
   (engine, grid, lane, headers) reads this instead.

   `CalEvent.dayIndex` stays in canonical space (0 = Monday … 6 = Sunday)
   so stored events mean the same thing in every view; the descriptor
   maps canonical days ↔ visible columns.
   ──────────────────────────────────────────────────────────────────── */

export type ChronoView = "week" | "day" | number;

export interface ViewDescriptor {
  /** visible column count */
  dayCount: number;
  /** actual date per column */
  days: Date[];
  /** canonical (Mon-based 0–6) day per column */
  canonical: number[];
  /** column showing today, or -1 */
  todayIndex: number;
  /** per-column labels derived from real dates */
  namesShort: string[];
  namesLong: string[];
  /** canonical day → visible column, or -1 when off-screen */
  columnOf: (canonicalDay: number) => number;
}

const canonicalOf = (d: Date) => (d.getDay() + 6) % 7;
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * Resolve a view into concrete columns.
 * - "week": weekStartsOn-aligned week containing `date` (7 columns)
 * - "day": just `date`, full width
 * - n (2–7): n days starting at `date`
 */
export function resolveView(
  view: ChronoView = "week",
  weekStartsOn: number = 1,
  date: Date = new Date(),
): ViewDescriptor {
  const anchor = new Date(date);
  anchor.setHours(0, 0, 0, 0);

  let start: Date;
  let count: number;
  if (view === "week") {
    start = new Date(anchor);
    start.setDate(start.getDate() - ((start.getDay() - weekStartsOn + 7) % 7));
    count = 7;
  } else if (view === "day") {
    start = anchor;
    count = 1;
  } else {
    start = anchor;
    count = Math.max(2, Math.min(7, Math.round(view)));
  }

  const days: Date[] = Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const canonical = days.map(canonicalOf);
  const today = new Date();
  const columns = new Map(canonical.map((c, col) => [c, col]));

  return {
    dayCount: count,
    days,
    canonical,
    todayIndex: days.findIndex((d) => sameDay(d, today)),
    namesShort: days.map((d) =>
      d.toLocaleDateString("en-US", { weekday: "short" }),
    ),
    namesLong: days.map((d) =>
      d.toLocaleDateString("en-US", { weekday: "long" }),
    ),
    columnOf: (c) => columns.get(c) ?? -1,
  };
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
