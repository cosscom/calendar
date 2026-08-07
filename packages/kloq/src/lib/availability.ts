/**
 * Availability — free/busy arithmetic. Pure, no React, no DOM, no network.
 *
 * The question this file answers is the inverse of `lib/conflicts.ts`. That
 * one asks "does this proposed time collide with something?"; this one asks
 * "given everything already on the calendar, when *could* somebody book me?"
 * Same primitives, opposite direction — which is why every busy-time decision
 * here goes through `isBlocking`/`eventInterval` rather than a second,
 * subtly-different overlap test. If an all-day banner stops blocking meetings
 * in `conflicts.ts`, it stops blocking slots here, on the same line of code.
 *
 * Three things are worth stating up front, because they're the parts that are
 * easy to get quietly wrong:
 *
 * 1. **Working hours are wall-clock, busy times are instants.** "9–5 on
 *    weekdays" is a statement about a clock on a wall in some zone; an event
 *    is an absolute moment. So each day's window is re-derived from the wall
 *    clock through `instantFromWallClock`, which means a DST day is 23 or 25
 *    hours long and 9am is still 9am on both sides of it. Adding 86 400 000ms
 *    in a loop would silently drift an hour twice a year.
 * 2. **Buffers are guard rails, not padding.** A slot with a 15-minute
 *    "before" buffer still *starts* when it says it does — the buffer only
 *    widens the region that has to be empty. Returning the padded interval
 *    would put the buffer in the invitee's calendar, which is the host's
 *    time, not theirs.
 * 3. **Nothing here books anything.** There is no backend, no "hold", no
 *    optimistic reservation. `freeSlots` is a function of its arguments, so
 *    two calls a millisecond apart can legitimately return the same slot
 *    twice — the host's booking flow owns the race, exactly like `onCommit`
 *    owns persistence.
 */

import type { CalEvent } from "./calendar-types";
import {
  eventInterval,
  isBlocking,
  type ConflictOptions,
  type EventInterval,
} from "./conflicts";
import {
  instantFromWallClock,
  isValidTimeZone,
  localZone,
  toMs,
  wallClockIn,
  type InstantLike,
} from "./timezone";

/* -------------------------------------------------------------------------
 * Working hours
 * ---------------------------------------------------------------------- */

/** `0` = Sunday … `6` = Saturday — the numbering `Date#getDay` uses. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * A window inside one day, in **wall-clock minutes from midnight**, half-open:
 * `{ start: 540, end: 1020 }` is 9am–5pm.
 *
 * `end` may be `1440` (midnight at the end of the day) but never more — a
 * window that ran past midnight would belong to two weekdays at once, and
 * "Friday 22:00–02:00" is two entries, not one. Splitting it is the caller's
 * job because only the caller knows whether the small hours are Friday's
 * night shift or Saturday's.
 */
export interface TimeWindow {
  start: number;
  end: number;
}

/**
 * Working hours as a week. A weekday that is absent, or maps to an empty
 * list, is simply not a working day — there is no separate "days off" list to
 * keep in sync with this one.
 */
export type WeeklyHours = Partial<Record<Weekday, readonly TimeWindow[]>>;

/** Minutes in a day — the upper bound on a {@link TimeWindow}. */
export const DAY_MINUTES = 1440;

/** Mon–Fri, 9am–5pm. The default every field below is measured against. */
export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
  1: [{ start: 540, end: 1020 }],
  2: [{ start: 540, end: 1020 }],
  3: [{ start: 540, end: 1020 }],
  4: [{ start: 540, end: 1020 }],
  5: [{ start: 540, end: 1020 }],
};

/** Every weekday, Sunday-first. */
export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/**
 * Build a week from one window and a set of days — the bridge from the
 * component's `WorkingHours` (`{ start: 9, end: 17 }`, in *hours*) to the
 * per-weekday model. Hours in, minutes out.
 */
export function weeklyHoursFrom(
  hours: { start: number; end: number },
  days: readonly Weekday[] = [1, 2, 3, 4, 5],
): WeeklyHours {
  const window = { start: hours.start * 60, end: hours.end * 60 };
  const out: WeeklyHours = {};
  for (const d of days) out[d] = [window];
  return normalizeWeeklyHours(out);
}

/**
 * Sort, clamp and merge each weekday's windows.
 *
 * Overlapping and touching windows are merged (`9–12` + `12–17` is one 9–17
 * window, not two), because otherwise a slot could be generated twice — once
 * per window — and dedupe would have to happen at the end where the reason
 * for it is no longer visible. Zero-length and inverted windows are dropped.
 */
export function normalizeWeeklyHours(weekly: WeeklyHours): WeeklyHours {
  const out: WeeklyHours = {};
  for (const day of WEEKDAYS) {
    const list = weekly[day];
    if (!list || list.length === 0) continue;
    const clean = list
      .map((w) => ({
        start: clampDayMinute(w.start),
        end: clampDayMinute(w.end),
      }))
      .filter((w) => w.end > w.start)
      .sort((a, b) => a.start - b.start || a.end - b.end);
    if (clean.length === 0) continue;
    const merged: TimeWindow[] = [clean[0]];
    for (const w of clean.slice(1)) {
      const last = merged[merged.length - 1];
      if (w.start <= last.end) last.end = Math.max(last.end, w.end);
      else merged.push(w);
    }
    out[day] = merged;
  }
  return out;
}

const clampDayMinute = (m: number) =>
  Number.isFinite(m) ? Math.min(DAY_MINUTES, Math.max(0, Math.round(m))) : 0;

/** Total working minutes in a week. `0` means "never available". */
export function weeklyMinutes(weekly: WeeklyHours): number {
  let total = 0;
  for (const day of WEEKDAYS)
    for (const w of weekly[day] ?? []) total += Math.max(0, w.end - w.start);
  return total;
}

/* -------------------------------------------------------------------------
 * Rules
 * ---------------------------------------------------------------------- */

/** How long a bookable slot is and what has to be true around it. */
export interface AvailabilityRules {
  /** slot length in minutes. Clamped to ≥ 1. */
  duration: number;
  /** working hours per weekday. Default: {@link DEFAULT_WEEKLY_HOURS}. */
  weekly?: WeeklyHours;
  /**
   * How far apart slot *starts* are, in minutes. Default 15.
   *
   * Independent of `duration` on purpose: 30-minute meetings offered every
   * 15 minutes (overlapping candidates, only one of which gets booked) is a
   * real and common configuration, and so is 30/30.
   */
  slotInterval?: number;
  /** minutes that must be free immediately BEFORE a slot. Default 0. */
  bufferBefore?: number;
  /** minutes that must be free immediately AFTER a slot. Default 0. */
  bufferAfter?: number;
  /**
   * Minutes from `now` before the first bookable slot — "don't let anyone
   * book me in the next two hours". Default 0.
   */
  minimumNotice?: number;
  /**
   * Cap on slots offered per calendar day (in {@link timeZone}). Absent means
   * no cap. This is a *display* cap on the offer, not a booking limit; a host
   * enforcing "max 3 meetings a day" has to count real bookings too.
   */
  maxPerDay?: number;
  /**
   * The zone the working hours are expressed in. Default: the runtime's.
   * An unknown id falls back to the runtime's rather than throwing — same
   * policy as `coerceTimeZone`.
   */
  timeZone?: string;
}

/** Default slot granularity, in minutes. */
export const DEFAULT_SLOT_INTERVAL = 15;

/** Fully-resolved rules — every field present, every lookup total. */
export interface ResolvedRules {
  duration: number;
  weekly: WeeklyHours;
  slotInterval: number;
  bufferBefore: number;
  bufferAfter: number;
  minimumNotice: number;
  maxPerDay: number | undefined;
  timeZone: string;
}

const nonNegative = (n: number | undefined, fallback = 0) =>
  Number.isFinite(n) && (n as number) > 0 ? Math.round(n as number) : fallback;

/** Validate and fill in. Never throws; nonsense becomes the default. */
export function resolveRules(rules: AvailabilityRules): ResolvedRules {
  const zone = rules.timeZone;
  return {
    duration: Math.max(1, nonNegative(rules.duration, 30)),
    weekly: normalizeWeeklyHours(rules.weekly ?? DEFAULT_WEEKLY_HOURS),
    slotInterval: Math.max(
      1,
      nonNegative(rules.slotInterval, DEFAULT_SLOT_INTERVAL),
    ),
    bufferBefore: nonNegative(rules.bufferBefore),
    bufferAfter: nonNegative(rules.bufferAfter),
    minimumNotice: nonNegative(rules.minimumNotice),
    maxPerDay:
      rules.maxPerDay === undefined || !Number.isFinite(rules.maxPerDay)
        ? undefined
        : Math.max(0, Math.round(rules.maxPerDay)),
    timeZone: zone && isValidTimeZone(zone) ? zone : localZone(),
  };
}

/* -------------------------------------------------------------------------
 * Busy time
 * ---------------------------------------------------------------------- */

/**
 * Sort and union a list of intervals. Touching intervals merge — `[9,10)` and
 * `[10,11)` become `[9,11)` — which is correct for a *busy* union even though
 * touching is deliberately not an overlap for conflict detection: back-to-back
 * meetings don't conflict with each other, but they do jointly occupy 9–11.
 */
export function mergeIntervals(
  list: readonly EventInterval[],
): EventInterval[] {
  const sorted = [...list]
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: EventInterval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ start: i.start, end: i.end });
  }
  return out;
}

/**
 * The merged time these events occupy.
 *
 * Delegates the "does this event occupy time at all?" decision entirely to
 * `isBlocking`, so the defaults are `conflicts.ts`'s defaults: `busy: false`
 * events don't block, all-day events don't block (pass
 * `{ includeAllDay: true }` if yours do), and declined attendees are ignored.
 */
export function busyIntervals(
  events: readonly CalEvent[],
  opts: ConflictOptions = {},
): EventInterval[] {
  const raw: EventInterval[] = [];
  for (const e of events) {
    if (!isBlocking(e, opts)) continue;
    const i = eventInterval(e);
    if (i) raw.push(i);
  }
  return mergeIntervals(raw);
}

/* -------------------------------------------------------------------------
 * Working windows, as instants
 * ---------------------------------------------------------------------- */

/** Epoch-ms day boundaries plus the weekday, for one calendar day in a zone. */
export interface ZonedDay {
  /** midnight at the start of the day, epoch ms */
  startMs: number;
  year: number;
  month: number;
  day: number;
  weekday: Weekday;
}

/** The weekday of a wall-clock date, without going through a local `Date`. */
const weekdayOf = (year: number, month: number, day: number): Weekday =>
  new Date(Date.UTC(year, month - 1, day)).getUTCDay() as Weekday;

/**
 * The calendar days a range touches, in `timeZone`, earliest first.
 *
 * Days are walked by incrementing the wall-clock day number and re-resolving,
 * never by adding 24 hours — which is the whole reason DST works here.
 */
export function zonedDays(
  from: InstantLike,
  to: InstantLike,
  timeZone: string,
): ZonedDay[] {
  const fromMs = toMs(from);
  const toMsValue = toMs(to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMsValue)) return [];
  if (toMsValue <= fromMs) return [];

  const first = wallClockIn(fromMs, timeZone);
  const out: ZonedDay[] = [];
  // + 2 covers both the partial first day and any offset shift at the end.
  const maxDays = Math.ceil((toMsValue - fromMs) / 86_400_000) + 2;
  for (let i = 0; i < maxDays; i++) {
    const startMs = instantFromWallClock(
      { year: first.year, month: first.month, day: first.day + i, hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    if (Number.isNaN(startMs)) break;
    if (startMs >= toMsValue) break;
    // Re-read the wall clock: `day + i` was normalised across month ends, and
    // on a day whose midnight falls in a DST gap the resolved instant is 1am.
    const w = wallClockIn(startMs, timeZone);
    out.push({
      startMs,
      year: w.year,
      month: w.month,
      day: w.day,
      weekday: weekdayOf(w.year, w.month, w.day),
    });
  }
  return out;
}

/**
 * The working hours in `[from, to)` as absolute intervals.
 *
 * Windows are **not** clipped to the range: they're the real shape of the
 * working day, so slot alignment stays anchored to 9:00 even when the caller
 * asks for availability starting at 9:07. Filtering to the range happens on
 * whole slots, where an off-by-one is visible.
 *
 * A window that doesn't intersect the range at all IS dropped, though —
 * `[from, to)` in a zone can touch a calendar day whose working hours are
 * entirely outside it, and returning that day's window would make the result
 * read as "you're available then" when nothing ever offers it.
 */
export function workingWindows(
  from: InstantLike,
  to: InstantLike,
  rules: AvailabilityRules,
): EventInterval[] {
  return resolvedWindows(from, to, resolveRules(rules));
}

/** The same, skipping a re-resolve when the caller already has one. */
function resolvedWindows(
  from: InstantLike,
  to: InstantLike,
  r: ResolvedRules,
): EventInterval[] {
  const fromMs = toMs(from);
  const toMsValue = toMs(to);
  const out: EventInterval[] = [];
  for (const d of zonedDays(from, to, r.timeZone)) {
    for (const w of r.weekly[d.weekday] ?? []) {
      const start = instantFromWallClock(
        { year: d.year, month: d.month, day: d.day, hour: 0, minute: w.start, second: 0 },
        r.timeZone,
      );
      const end = instantFromWallClock(
        { year: d.year, month: d.month, day: d.day, hour: 0, minute: w.end, second: 0 },
        r.timeZone,
      );
      if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue;
      if (end <= fromMs || start >= toMsValue) continue;
      out.push({ start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/* -------------------------------------------------------------------------
 * Slots
 * ---------------------------------------------------------------------- */

/** A bookable window: half-open epoch ms, exactly `duration` long. */
export interface Slot {
  start: number;
  end: number;
}

/** Everything `freeSlots` needs. */
export interface FreeSlotsOptions {
  /** The calendar to work around. Ignored if `busy` is given. */
  events?: readonly CalEvent[];
  /**
   * Pre-computed busy time, for a host that already has free/busy from a
   * provider and never materialised the events. Takes precedence over
   * `events`; does not have to be sorted or merged.
   */
  busy?: readonly EventInterval[];
  rules: AvailabilityRules;
  /** start of the search range, inclusive */
  from: InstantLike;
  /** end of the search range, exclusive */
  to: InstantLike;
  /** "now", for minimum notice. Default `Date.now()`. */
  now?: InstantLike;
  /** passed straight through to `isBlocking` when deriving busy time */
  conflicts?: ConflictOptions;
  /** stop after this many slots. Useful for "next 5 times" UIs. */
  limit?: number;
}

/**
 * Every slot that fits.
 *
 * A slot is offered when all of these hold:
 *  - it lies wholly inside one working window (never spanning a lunch break);
 *  - its start is on the `slotInterval` grid, counted from the window start;
 *  - `[start - bufferBefore, end + bufferAfter)` intersects no busy time;
 *  - its start is at or after `now + minimumNotice`, and at or after `from`;
 *  - it ends at or before `to`;
 *  - its day hasn't already hit `maxPerDay`.
 *
 * Returned earliest-first, and always disjoint from itself only when
 * `slotInterval >= duration` — overlapping candidates are a legitimate
 * configuration, not a bug.
 */
export function freeSlots(opts: FreeSlotsOptions): Slot[] {
  const r = resolveRules(opts.rules);
  const fromMs = toMs(opts.from);
  const toMsValue = toMs(opts.to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMsValue)) return [];

  const nowMs = opts.now === undefined ? Date.now() : toMs(opts.now);
  const earliest = Math.max(
    fromMs,
    Number.isFinite(nowMs) ? nowMs + r.minimumNotice * 60_000 : fromMs,
  );
  if (earliest >= toMsValue) return [];

  const busy = opts.busy
    ? mergeIntervals(opts.busy)
    : busyIntervals(opts.events ?? [], opts.conflicts);

  const durationMs = r.duration * 60_000;
  const stepMs = r.slotInterval * 60_000;
  const beforeMs = r.bufferBefore * 60_000;
  const afterMs = r.bufferAfter * 60_000;
  const limit = opts.limit === undefined ? Infinity : Math.max(0, opts.limit);

  const out: Slot[] = [];
  const perDay = new Map<string, number>();
  // Busy is sorted; slots are generated in order, so one advancing cursor is
  // enough — no per-slot scan of the whole busy list.
  let cursor = 0;

  for (const window of resolvedWindows(fromMs, toMsValue, r)) {
    if (out.length >= limit) break;
    for (
      let start = window.start;
      start + durationMs <= window.end;
      start += stepMs
    ) {
      if (out.length >= limit) break;
      const end = start + durationMs;
      if (start < earliest) continue;
      if (end > toMsValue) break;

      const guardStart = start - beforeMs;
      const guardEnd = end + afterMs;
      while (cursor > 0 && busy[cursor - 1]?.end > guardStart) cursor--;
      while (cursor < busy.length && busy[cursor].end <= guardStart) cursor++;
      if (cursor < busy.length && busy[cursor].start < guardEnd) continue;

      if (r.maxPerDay !== undefined) {
        const key = dayKey(start, r.timeZone);
        const used = perDay.get(key) ?? 0;
        if (used >= r.maxPerDay) continue;
        perDay.set(key, used + 1);
      }
      out.push({ start, end });
    }
  }
  return out;
}

/** The first slot, or `null`. `freeSlots` with `limit: 1`, named. */
export function nextAvailableSlot(opts: FreeSlotsOptions): Slot | null {
  return freeSlots({ ...opts, limit: 1 })[0] ?? null;
}

/* -------------------------------------------------------------------------
 * Grouping & description
 * ---------------------------------------------------------------------- */

/** `"2026-08-07"` for an instant, on `timeZone`'s wall clock. */
export function dayKey(at: InstantLike, timeZone: string): string {
  const w = wallClockIn(at, timeZone);
  return `${String(w.year).padStart(4, "0")}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

/** One day's worth of offered slots. */
export interface SlotDay {
  /** `"2026-08-07"`, in the rules' zone */
  date: string;
  weekday: Weekday;
  slots: Slot[];
}

/**
 * Group slots into calendar days, in order. Days with no slots are absent —
 * a "no times available" column is the caller's decision to render, and it
 * needs the working-hours week to know which days should have had any.
 */
export function groupSlotsByDay(
  slots: readonly Slot[],
  timeZone?: string,
): SlotDay[] {
  const zone = timeZone && isValidTimeZone(timeZone) ? timeZone : localZone();
  const out: SlotDay[] = [];
  const index = new Map<string, SlotDay>();
  for (const s of slots) {
    const w = wallClockIn(s.start, zone);
    const date = dayKey(s.start, zone);
    let day = index.get(date);
    if (!day) {
      day = { date, weekday: weekdayOf(w.year, w.month, w.day), slots: [] };
      index.set(date, day);
      out.push(day);
    }
    day.slots.push(s);
  }
  return out;
}

/** Injectable names, so nothing in this file calls `toLocaleDateString`. */
export interface DescribeHoursOptions {
  /** short weekday names, Sunday-first */
  weekdaysShort?: readonly string[];
  /** minutes-from-midnight → a clock label. Default `formatMinutes`-ish. */
  formatTime?: (minutes: number) => string;
  /** returned when nothing is available. Default `"No working hours"`. */
  empty?: string;
}

const DEFAULT_WEEKDAYS_SHORT = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

/** 12-hour, en-US, matching `formatMinutes`'s legacy output. */
const defaultFormatTime = (min: number): string => {
  const h = Math.floor(min / 60) % 24;
  const m = Math.round(min % 60);
  if (min >= DAY_MINUTES) return "midnight";
  const period = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0
    ? `${h12} ${period}`
    : `${h12}:${String(m).padStart(2, "0")} ${period}`;
};

/**
 * `"Mon–Fri, 9 AM – 5 PM"` — the one-line summary of a working week.
 *
 * Consecutive days sharing an identical window collapse into a range, which
 * is what makes the common case one short phrase instead of five. Days with
 * different hours are listed separately, joined by `"; "`.
 */
export function describeWeeklyHours(
  weekly: WeeklyHours,
  opts: DescribeHoursOptions = {},
): string {
  const names = opts.weekdaysShort ?? DEFAULT_WEEKDAYS_SHORT;
  const fmt = opts.formatTime ?? defaultFormatTime;
  const normalized = normalizeWeeklyHours(weekly);

  // Monday-first: "Mon–Fri" is one run, "Sun, Mon–Fri" would not be.
  const order: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
  const signature = (d: Weekday) =>
    (normalized[d] ?? []).map((w) => `${w.start}-${w.end}`).join(",");

  const runs: { days: Weekday[]; sig: string }[] = [];
  for (const d of order) {
    const sig = signature(d);
    if (sig === "") continue;
    const last = runs[runs.length - 1];
    const prevIndex = order.indexOf(d) - 1;
    const contiguous =
      last && prevIndex >= 0 && last.days[last.days.length - 1] === order[prevIndex];
    if (last && last.sig === sig && contiguous) last.days.push(d);
    else runs.push({ days: [d], sig });
  }
  if (runs.length === 0) return opts.empty ?? "No working hours";

  return runs
    .map((run) => {
      const label =
        run.days.length === 1
          ? names[run.days[0]]
          : run.days.length === 2
            ? `${names[run.days[0]]}, ${names[run.days[1]]}`
            : `${names[run.days[0]]}–${names[run.days[run.days.length - 1]]}`;
      const windows = (normalized[run.days[0]] ?? [])
        .map((w) => `${fmt(w.start)} – ${fmt(w.end)}`)
        .join(", ");
      return `${label}, ${windows}`;
    })
    .join("; ");
}

/** `"30 min"`, `"1 hr"`, `"1 hr 30 min"` — durations as a scheduler says them. */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  if (rest === 0) return `${h} hr`;
  return `${h} hr ${rest} min`;
}
