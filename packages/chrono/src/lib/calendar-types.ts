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

/* ────────────────────────────────────────────────────────────────────
   PlacedEvent — what the renderer and the engine actually consume.

   `CalEvent` is the STORE type: whatever the host handed us, in whatever
   space the store keeps. `PlacedEvent` is that event *placed into the
   current view* — visible column, minutes from midnight, one contiguous
   piece. The projection between them is a single `useMemo` in
   `calendar-app`; nothing below it ever sees a store event.

   Two rules make the split worth having:

    - `dayIndex` here is a VISIBLE COLUMN, never a canonical weekday.
      Every commit path converts back at the projection boundary.
    - `source` is the store event this came from. Commits read duration
      and identity from it, so a placement can never be mistaken for the
      thing it was placed from.
   ──────────────────────────────────────────────────────────────────── */

export interface PlacedEvent {
  id: string;
  title: string;
  description?: string;
  color: CalEvent["color"];

  location?: string;
  meetingUrl?: string;
  attendees?: Attendee[];
  busy?: boolean;
  readOnly?: boolean;
  calendarId?: string;

  allDay: boolean;
  /** VISIBLE COLUMN, not a canonical weekday */
  dayIndex: number;
  /** inclusive last column; always `=== dayIndex` for a timed event */
  endDayIndex: number;
  startMin: number;
  endMin: number;
  /**
   * Which piece of a split event this is. Reserved for cross-midnight
   * splitting, which arrives with real instants — until then a placement
   * is always the whole event, so this is always `{ i: 0, n: 1 }`.
   */
  segment: { i: number; n: number };
  /** the store event this placement came from */
  source: CalEvent;
}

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

/* ────────────────────────────────────────────────────────────────────
   Instants — the real-date vocabulary.

   Nothing imports these yet. They are the primitives the store will move
   to when `CalEvent` stops being week-relative: a timed event becomes a
   pair of `Instant`s, an all-day event a pair of date-only strings, and
   the view descriptor keeps doing exactly what it does today — mapping
   real days to visible columns.

   Everything here is pure and works in LOCAL time, which is the time the
   grid is drawn in. A date-only string is a *calendar day*, not an epoch
   moment: it parses to local midnight, never UTC midnight.
   ──────────────────────────────────────────────────────────────────── */

/**
 * A point in time, serialised.
 *
 *  - timed:   RFC 3339 with an offset — `"2026-02-11T09:30:00+01:00"`
 *             (a bare local datetime, no offset, is read as local time)
 *  - all-day: a date-only calendar day — `"2026-02-11"`
 */
export type Instant = string;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Is this instant a date-only (all-day) value rather than a moment?
 *
 * A shape check, not a validity check: `"2026-13-40"` matches, and then
 * rolls over in `parseInstant` the way `new Date(y, m, d)` does.
 */
export function isDateOnly(s: Instant): boolean {
  return DATE_ONLY.test(s);
}

/**
 * Epoch milliseconds for an instant, or `NaN` if it can't be parsed
 * (same failure mode as `Date.parse`, so callers can `Number.isNaN` it).
 *
 * Date-only values resolve to LOCAL midnight — `new Date("2026-02-11")`
 * would give UTC midnight, which is the wrong day in half the world.
 */
export function parseInstant(s: Instant): number {
  const m = DATE_ONLY.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(s);
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local calendar day of a Date as `"YYYY-MM-DD"`. */
export function toDateOnlyString(d: Date): Instant {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Midnight at the start of `d`'s local day. Never mutates the input. */
export function startOfLocalDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

/** `n` days later (or earlier) in local calendar terms. Never mutates. */
export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

/** Visible column holding `d`'s local day, or -1 when it's off-screen. */
export function columnOfDate(view: ViewDescriptor, d: Date): number {
  return view.days.findIndex((day) => sameDay(day, d));
}

/** Minutes from local midnight — the grid's y axis. Seconds are dropped. */
export function minutesOfDate(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** Column index clamped into the view; a view always has ≥ 1 column. */
const clampColumn = (view: ViewDescriptor, col: number) =>
  Math.max(0, Math.min(view.days.length - 1, col));

/**
 * The instant at `minutes` past midnight in visible column `col`.
 *
 * Wall-clock arithmetic, so DST does what a calendar expects: minutes are
 * added to local midnight and the offset is read off the RESULT. A time
 * that doesn't exist (spring-forward gap) normalises forward, exactly as
 * `Date` does; the emitted offset is always the one in force at that
 * moment, so the string round-trips through `parseInstant` unchanged.
 *
 * `minutes` outside 0–1439 rolls the date, so `1440` is midnight the
 * following day — the same convention the ICS exporter uses.
 */
export function instantAt(
  view: ViewDescriptor,
  col: number,
  minutes: number,
): Instant {
  const d = startOfLocalDay(view.days[clampColumn(view, col)]);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  // getTimezoneOffset is minutes WEST of UTC — the sign flips in the string
  const off = -d.getTimezoneOffset();
  const zone =
    off === 0
      ? "Z"
      : `${off < 0 ? "-" : "+"}${pad2(Math.floor(Math.abs(off) / 60))}:${pad2(Math.abs(off) % 60)}`;
  return (
    `${toDateOnlyString(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` +
    zone
  );
}

/** The date-only instant for visible column `col`. */
export function dateOnlyAt(view: ViewDescriptor, col: number): Instant {
  return toDateOnlyString(view.days[clampColumn(view, col)]);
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
