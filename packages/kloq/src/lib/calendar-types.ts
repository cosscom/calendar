/** Shared calendar domain types + grid constants. */

import {
  describeAuthoredZone,
  formatInstantInZone,
  isForeignZone,
  toMs,
  unzonedInstant,
  zonedDate,
  type InstantLike,
} from "./timezone";
import { MS_PER_DAY, MINUTES_PER_DAY, pad2, sameDay } from "./date-math";

/* ────────────────────────────────────────────────────────────────────
   Display zones.

   Every helper below works in WALL-CLOCK terms, and until now the wall was
   always the browser's. `displayTimeZone` makes it configurable — "travel to
   time zone" — and the mechanism is `lib/timezone`'s proxy `Date`: a `Date`
   whose local getters read some other zone's clock. Hand one to
   `startOfLocalDay`, `minutesOfDate` or `daysBetween` and they answer in the
   display zone with no change at all.

   So the helpers that *consume* a Date need nothing. The ones that CREATE or
   SERIALISE an instant do, because they have to know which clock the wall
   they're reading belongs to — those take an optional trailing `timeZone`,
   and with it omitted every one of them is byte-identical to what it was.
   ──────────────────────────────────────────────────────────────────── */

/** A `Date` whose local getters read `timeZone`'s wall clock, or a plain `Date` when no zone is given. */
export function displayDate(t: InstantLike, timeZone?: string): Date {
  return timeZone ? zonedDate(t, timeZone) : new Date(toMs(t));
}

/** Now, on the display zone's clock. */
export function displayNow(timeZone?: string): Date {
  return displayDate(Date.now(), timeZone);
}

/** RSVP state for an invitee. Absent is treated as "pending". */
export type AttendeeStatus = "accepted" | "declined" | "tentative" | "pending";

/** One invitee. `email` is the identity (dedupe key, ICS `mailto:` value). */
export interface Attendee {
  email: string;
  name?: string;
  status?: AttendeeStatus;
  /** RFC 5545 `ROLE=OPT-PARTICIPANT` */
  optional?: boolean;
}

/** Palette keys, not hexes — every event is tinted through the theme table. */
export type EventColor = "blue" | "violet" | "emerald" | "amber" | "rose";

/** Fallback colour when neither the event nor its calendar names one. */
export const DEFAULT_EVENT_COLOR: EventColor = "blue";

/** How a reminder wants to reach you. The component never delivers either — see {@link Reminder}. */
export type ReminderMethod = "popup" | "email";

/**
 * One alert on an event. `minutesBefore` > 0 is before, 0 at start, < 0 after (RFC 5545 TRIGGER, sign flipped).
 * Data only: nothing here schedules or fires; hosts use `nextReminderAt` (`lib/reminders.ts`).
 */
export interface Reminder {
  minutesBefore: number;
  method?: ReminderMethod;
}

/** Everything a stored event carries except *when* it is — see `CalEvent`. */
interface CalEventCore {
  id: string;
  title: string;
  description?: string;
  /** Optional on purpose: absent falls back to the calendar's colour (`resolveEventColor`). */
  color?: EventColor;

  /** free-text place */
  location?: string;
  /** video-call link */
  meetingUrl?: string;
  /** invitees in insertion order; `email` is the dedupe key */
  attendees?: Attendee[];
  /** RFC 5545 `ORGANIZER` as a bare address; independent of the attendee list */
  organizer?: string;
  /** alerts as offsets from start; canonicalised by `normalizeReminders` */
  reminders?: Reminder[];
  /** free/busy; absent means busy */
  busy?: boolean;
  /** cannot be edited, moved, resized or deleted from this UI */
  readOnly?: boolean;
  /** source calendar id */
  calendarId?: string;
  /** RFC 5545 `RRULE` value without the `RRULE:` prefix; parsed by `lib/rrule.ts` */
  rrule?: string;
  /** occurrence starts excluded from `rrule` — RFC 5545 `EXDATE` */
  exdates?: Instant[];
  /** detached occurrence: start of the series instance this replaces — RFC 5545 `RECURRENCE-ID` */
  recurrenceId?: Instant;
  /**
   * IANA zone the wall-clock time was authored in. Provenance only — `start`/`end` decide placement.
   * Set on authoring and left alone by drags; shown only when it differs from the display zone.
   */
  timeZone?: string;
}

/** A timed event: two offset-qualified instants, `"2026-08-07T09:00:00+01:00"`. */
export interface TimedCalEvent extends CalEventCore {
  allDay?: false;
  start: Instant;
  end: Instant;
}

/**
 * An all-day event: two date-only instants. `end` is EXCLUSIVE (RFC 5545 date-only `DTEND`);
 * the inclusive conversion lives only in `dateOnlyAfter` and the projection.
 */
export interface AllDayCalEvent extends CalEventCore {
  allDay: true;
  start: Instant;
  end: Instant;
}

/** A stored event, discriminated on `allDay`. */
export type CalEvent = TimedCalEvent | AllDayCalEvent;

/** A partial update. Deliberately loose (collapses the union) so it can express "make this all-day". */
export type CalEventPatch = Partial<Omit<CalEvent, "id">>;

/** Busy unless explicitly marked free — absent `busy` is busy. */
export const isBusy = (e: Pick<CalEvent, "busy">) => e.busy !== false;

/** The shape the zone helpers need — a `CalEvent` or a `PlacedEvent.source`. */
type ZonedEvent = Pick<CalEvent, "start" | "end" | "timeZone" | "allDay">;

/** Does the authored zone disagree with the display zone? All-day events never qualify. */
export function hasForeignZone(e: ZonedEvent, displayZone: string): boolean {
  return !e.allDay && isForeignZone(e.timeZone, displayZone);
}

/** `"9:00 AM – 10:00 AM GMT+1 · London"`, or `""` when there is nothing to say. */
export function eventZoneNote(
  e: ZonedEvent,
  displayZone: string,
  opts: TimeFormatOptions = {},
): string {
  if (e.allDay) return "";
  return describeAuthoredZone(
    parseInstant(e.start),
    parseInstant(e.end),
    e.timeZone,
    displayZone,
    opts,
  );
}

/* ────────────────────────────────────────────────────────────────────
   PlacedEvent — what the renderer and the engine actually consume.

   `CalEvent` is the STORE type: whatever the host handed us, in whatever
   space the store keeps. `PlacedEvent` is that event *placed into the
   current view* — visible column, minutes from midnight, one contiguous
   piece. The projection between them is a single `useMemo` in
   `calendar-app`; nothing below it ever sees a store event.

   Two rules make the split worth having:

    - `dayIndex` here is a VISIBLE COLUMN. The store holds instants;
      every commit path materialises instants again at the projection
      boundary, and nothing below it ever builds one.
    - `source` is the store event this came from. Commits read duration
      and identity from it, so a placement can never be mistaken for the
      thing it was placed from.

   A timed event that runs past midnight is SPLIT here: one placement per
   visible day it touches, each clipped to its own day, carrying
   `segment: { i, n }` and a distinct {@link PlacementId}.
   ──────────────────────────────────────────────────────────────────── */

/**
 * The id of a PLACEMENT, not a store event. One of:
 *  - the bare store id, for a plain event inside one day;
 *  - `` `${masterId}#${occurrenceStart}` `` for one instance of a series;
 *  - `` `${id}@${segmentIndex}` `` for one day-slice of a cross-midnight event (suffixes compose in that order).
 * `masterIdOf` is the only bridge back to a store id.
 */
export type PlacementId = string & { readonly __placement: unique symbol };

/** Assert a string is a placement id. Only the projection and DOM readers (`data-cal-event`) may call this. */
export const asPlacementId = (id: string): PlacementId => id as PlacementId;

/** A STORE id — any string that is *not* a {@link PlacementId}; makes `store.update(placed.id)` a compile error. */
export type StoreId = string & { readonly __placement?: never };

export interface PlacedEvent {
  id: PlacementId;
  title: string;
  description?: string;
  /** resolved via `resolveEventColor`; `source.color` is the event's own */
  color: EventColor;

  location?: string;
  meetingUrl?: string;
  attendees?: Attendee[];
  busy?: boolean;
  readOnly?: boolean;
  calendarId?: string;

  allDay: boolean;
  /** visible column, not a canonical weekday */
  dayIndex: number;
  /** inclusive last column; `=== dayIndex` for a timed event */
  endDayIndex: number;
  startMin: number;
  endMin: number;
  /** piece `i` of `n` over the EVENT's days (not the visible ones); `{ i: 0, n: 1 }` when it fits in one day */
  segment: { i: number; n: number };
  /** the store event this placement came from */
  source: CalEvent;
}

/** Does this placement's leading edge cut mid-event? */
export const continuesBefore = (e: Pick<PlacedEvent, "segment">): boolean =>
  e.segment.i > 0;

/** Does this placement's trailing edge cut into the next day? */
export const continuesAfter = (e: Pick<PlacedEvent, "segment">): boolean =>
  e.segment.i < e.segment.n - 1;

/** Canonical Monday-first short names. Fallback only — pass `view.namesShort` for user-visible labels. */
export const DAY_NAMES_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Thu – Fri" for a span of visible columns; `names` is per-column (`view.namesShort`). */
export function formatDaySpan(
  startDay: number,
  endDay: number,
  names: string[] = DAY_NAMES_SHORT,
): string {
  const a = names[startDay] ?? `Day ${startDay + 1}`;
  const b = names[endDay] ?? `Day ${endDay + 1}`;
  return startDay === endDay ? a : `${a} – ${b}`;
}

/* ────────────────────────────────────────────────────────────────────
   View descriptor — the single source of truth for what days are on
   screen. Everything that used to assume "7 columns, Monday first"
   (engine, grid, lane, headers) reads this instead.

   `days` is the whole mapping now that events carry real instants: a
   column IS a date. The old canonical-weekday indirection
   (`canonical` / `columnOf`) is gone with it.
   ──────────────────────────────────────────────────────────────────── */

export type KloqView = "week" | "day" | "month" | "agenda" | "year" | number;

/** A view's shape, independent of how many days it shows. `"days"` is the n-day view. */
export type KloqViewKind =
  | "day"
  | "days"
  | "week"
  | "month"
  | "agenda"
  | "year";

/** n-day bounds; a 1-day n-view is just `"day"`. */
export const MIN_N_DAY_VIEW = 2;
export const MAX_N_DAY_VIEW = 14;

/** A month grid is always 6 rows of 7 for a stable height. */
export const MONTH_WEEKS = 6;
export const MONTH_DAYS = MONTH_WEEKS * 7;

/** Days per agenda page. */
export const AGENDA_DAYS = 30;

/** Months in a year view. */
export const YEAR_MONTHS = 12;

/** The shape of a view. `2` and `9` are both `"days"`; their `n` is `dayCount`. */
export function viewKind(view: KloqView): KloqViewKind {
  if (
    view === "week" ||
    view === "day" ||
    view === "month" ||
    view === "agenda" ||
    view === "year"
  )
    return view;
  return "days";
}

/** Does this view draw the scrollable hour grid? */
export function isTimeGridView(view: KloqView | KloqViewKind): boolean {
  const kind =
    view === "days" ? "days" : viewKind(view as KloqView);
  return kind === "day" || kind === "days" || kind === "week";
}

export interface ViewDescriptor {
  /** the view's shape */
  kind: KloqViewKind;
  /** visible column count */
  dayCount: number;
  /** actual date per column, local midnight, consecutive */
  days: Date[];
  /** column showing today, or -1 */
  todayIndex: number;
  /** per-column labels derived from real dates */
  namesShort: string[];
  namesLong: string[];
  /** month views only: the 1st of the shown month (`days[0]` is week-aligned, so it can't be read off that) */
  month?: Date;
  /** year views only: 1 January of the shown year */
  year?: Date;
}

/** The part of a view the date helpers need. */
export interface DayColumns {
  days: Date[];
}

/** Back up to the `weekStartsOn`-aligned start of `d`'s week. Never mutates. */
export function startOfWeek(d: Date, weekStartsOn: number = 1): Date {
  const out = startOfLocalDay(d);
  out.setDate(out.getDate() - ((out.getDay() - weekStartsOn + 7) % 7));
  return out;
}

/**
 * Resolve a view into concrete columns (week 7, day 1, n-day 2–14, month 42 week-aligned, agenda 30, year 365/366).
 * `date` is read for its wall-clock Y/M/D and never zone-converted; `opts.timeZone` only decides `todayIndex`.
 */
export function resolveView(
  view: KloqView = "week",
  weekStartsOn: number = 1,
  date: Date = new Date(),
  opts?: { locale?: string; timeZone?: string },
): ViewDescriptor {
  const anchor = startOfLocalDay(date);
  const kind = viewKind(view);

  let start: Date;
  let count: number;
  let month: Date | undefined;
  let year: Date | undefined;
  if (kind === "year") {
    year = new Date(anchor.getFullYear(), 0, 1);
    start = year;
    count = daysBetween(year, new Date(anchor.getFullYear() + 1, 0, 1));
  } else if (kind === "week") {
    start = startOfWeek(anchor, weekStartsOn);
    count = 7;
  } else if (kind === "day") {
    start = anchor;
    count = 1;
  } else if (kind === "month") {
    month = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    start = startOfWeek(month, weekStartsOn);
    count = MONTH_DAYS;
  } else if (kind === "agenda") {
    start = anchor;
    count = AGENDA_DAYS;
  } else {
    start = anchor;
    count = Math.max(
      MIN_N_DAY_VIEW,
      Math.min(MAX_N_DAY_VIEW, Math.round(view as number)),
    );
  }

  const days: Date[] = Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const today = displayNow(opts?.timeZone);

  return {
    kind,
    dayCount: count,
    days,
    month,
    year,
    todayIndex: days.findIndex((d) => sameDay(d, today)),
    namesShort: weekdayNames(days, opts?.locale, "short"),
    namesLong: weekdayNames(days, opts?.locale, "long"),
  };
}

// Memoised per weekday: a year view would otherwise make 730 Intl calls. The en-US default is load-bearing.
function weekdayNames(
  days: readonly Date[],
  locale: string | undefined,
  weekday: "short" | "long",
): string[] {
  const table = new Array<string | undefined>(7);
  return days.map((d) => {
    const i = d.getDay();
    return (table[i] ??= d.toLocaleDateString(locale ?? "en-US", { weekday }));
  });
}

/* ────────────────────────────────────────────────────────────────────
   Instants — the real-date vocabulary `CalEvent` is built from.

   A timed event is a pair of offset-qualified `Instant`s, an all-day event
   a pair of date-only strings, and the view descriptor maps real days to
   visible columns.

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

/** Is this a date-only (all-day) value? A shape check, not a validity check. */
export function isDateOnly(s: Instant): boolean {
  return DATE_ONLY.test(s);
}

/** Epoch ms for an instant, or `NaN`. Date-only values resolve to LOCAL midnight, never UTC. */
export function parseInstant(s: Instant): number {
  const m = DATE_ONLY.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(s);
}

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
export function columnOfDate(view: DayColumns, d: Date): number {
  return view.days.findIndex((day) => sameDay(day, d));
}

/** Minutes from local midnight — the grid's y axis. Seconds are dropped. */
export function minutesOfDate(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** Whole local calendar days from `a` to `b`. Rounds, so a 23/25-hour DST day counts as one. */
export function daysBetween(a: Date, b: Date): number {
  return Math.round(
    (startOfLocalDay(b).getTime() - startOfLocalDay(a).getTime()) / MS_PER_DAY,
  );
}

/**
 * Duration in WALL-CLOCK minutes, not elapsed ms, so a 1h meeting across a DST change stays 1h.
 * `timeZone` must be the display zone when one is set. Returns 0 if either instant is unparseable.
 */
export function wallMinutesBetween(
  start: Instant,
  end: Instant,
  timeZone?: string,
): number {
  const a = parseInstant(start);
  const b = parseInstant(end);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  const da = displayDate(a, timeZone);
  const db = displayDate(b, timeZone);
  return daysBetween(da, db) * MINUTES_PER_DAY + minutesOfDate(db) - minutesOfDate(da);
}

/** Column index clamped into the view; a view always has ≥ 1 column. */
const clampColumn = (view: DayColumns, col: number) =>
  Math.max(0, Math.min(view.days.length - 1, col));

/**
 * The instant at `minutes` past midnight in visible column `col`. Wall-clock arithmetic: the offset is
 * read off the result, so a spring-forward gap normalises forward. `1440` is midnight the next day.
 */
export function instantAt(
  view: DayColumns,
  col: number,
  minutes: number,
  timeZone?: string,
): Instant {
  const d = startOfLocalDay(view.days[clampColumn(view, col)]);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d, timeZone);
}

/** A `Date` as an offset-qualified instant. With `timeZone`, `d` is a proxy carrying that zone's wall clock. */
export function formatInstant(d: Date, timeZone?: string): Instant {
  if (timeZone) return formatInstantInZone(unzonedInstant(d, timeZone), timeZone);
  // getTimezoneOffset is minutes WEST of UTC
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

/**
 * `minutes` wall-clock minutes after `start`. Commits build `end` this way rather than stepping from
 * column midnight twice, which would skip a spring-forward gap twice. Returns `start` if unparseable.
 */
export function instantPlus(
  start: Instant,
  minutes: number,
  timeZone?: string,
): Instant {
  const ms = parseInstant(start);
  if (Number.isNaN(ms)) return start;
  const d = displayDate(ms, timeZone);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d, timeZone);
}

/** The date-only instant for visible column `col`. */
export function dateOnlyAt(view: DayColumns, col: number): Instant {
  return toDateOnlyString(view.days[clampColumn(view, col)]);
}

/**
 * The day AFTER column `col` — the exclusive all-day `end`. Not `dateOnlyAt(col + 1)`, which clamps
 * into the view and would collapse an event ending on the last column.
 */
export function dateOnlyAfter(view: DayColumns, col: number): Instant {
  return toDateOnlyString(addDays(view.days[clampColumn(view, col)], 1));
}

/* ────────────────────────────────────────────────────────────────────
   Grid geometry — the DEFAULTS.

   These were the single source of truth; they are now the fallback the
   resolved settings object is built from (`lib/calendar-config.ts`). They
   stay exported, and stay 64px / midnight-to-midnight / 15-5-15, because
   they're public API and because every helper below has to keep behaving
   identically for a caller that passes no options.

   Inside the component nothing reads these: `useKloqSettings()` (or, in the
   drag engine, `optsRef.current.settings`) carries the host's configuration.
   ──────────────────────────────────────────────────────────────────── */

export const HOUR_HEIGHT = 64; // px per hour
export const DAY_START_HOUR = 0;
export const DAY_END_HOUR = 24;
export const SNAP_MIN = 15;
export const SNAP_FINE_MIN = 5; // with ⌥ held
export const MIN_EVENT_MIN = 15;
export const DRAG_THRESHOLD_PX = 4;

/** Default-geometry px↔time. Configured geometry lives on `KloqSettings`. */
export const minutesToPx = (min: number) => (min / 60) * HOUR_HEIGHT;
export const pxToMinutes = (px: number) => (px / HOUR_HEIGHT) * 60;

export const snapMinutes = (min: number, step: number) =>
  Math.round(min / step) * step;

export const clampMinutes = (min: number) =>
  Math.max(DAY_START_HOUR * 60, Math.min(DAY_END_HOUR * 60, min));

/* ────────────────────────────────────────────────────────────────────
   Time formatting.

   `formatMinutes`/`formatRange` are public API and used to hardcode an
   en-US 12-hour clock. They now take an OPTIONAL options argument; with it
   omitted the output is unchanged, byte for byte, which is why the legacy
   path is hand-rolled rather than routed through `Intl`.
   ──────────────────────────────────────────────────────────────────── */

export interface TimeFormatOptions {
  /** BCP 47 tag; omit for en-US */
  locale?: string;
  /** force a 12- or 24-hour clock; omit and the locale decides */
  hour12?: boolean;
}

const hour12Cache = new Map<string, boolean>();
function localeIsHour12(locale: string | undefined): boolean {
  const key = locale ?? "";
  const hit = hour12Cache.get(key);
  if (hit !== undefined) return hit;
  let is12 = true;
  try {
    is12 =
      new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions()
        .hour12 ?? false;
  } catch {
    is12 = true;
  }
  hour12Cache.set(key, is12);
  return is12;
}

/** A throwaway Date carrying `min` as a local wall-clock time. */
const atMinutes = (min: number) => {
  const d = new Date(2000, 0, 1);
  d.setMinutes(Math.round(min));
  return d;
};

/**
 * A minute-of-day as a clock label — `"9 AM"`, `"9:30 AM"`, or `"13:30"` on a 24-hour clock.
 * On a 12-hour clock `:00` is dropped; on 24-hour it never is. Minutes past 1440 wrap.
 */
export function formatMinutes(min: number, opts?: TimeFormatOptions): string {
  const h = Math.floor(min / 60) % 24;
  const m = Math.round(min % 60);
  if (!opts || (opts.locale === undefined && opts.hour12 === undefined)) {
    const period = h < 12 ? "AM" : "PM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0
      ? `${h12} ${period}`
      : `${h12}:${String(m).padStart(2, "0")} ${period}`;
  }
  const use12 = opts.hour12 ?? localeIsHour12(opts.locale);
  const d = atMinutes(h * 60 + m);
  try {
    return d.toLocaleTimeString(
      opts.locale,
      use12
        ? m === 0
          ? { hour: "numeric", hour12: true }
          : { hour: "numeric", minute: "2-digit", hour12: true }
        : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
    );
  } catch {
    return formatMinutes(min);
  }
}

/** `"9 AM – 10 AM"`. Same options, same defaults, as `formatMinutes`. */
export function formatRange(
  startMin: number,
  endMin: number,
  opts?: TimeFormatOptions,
): string {
  return `${formatMinutes(startMin, opts)} – ${formatMinutes(endMin, opts)}`;
}
