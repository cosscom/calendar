/**
 * year-grid — the twelve mini-months, and how busy each of their days is.
 *
 * The year view is the only surface in the calendar that does NOT run through
 * `projectEvents`, and this module is why. Two separable pure pieces:
 *
 *  1. **`buildYearGrid`** — twelve 6×7 day grids, week-aligned, with the pad
 *     slots left as `null`.
 *  2. **`densityByDay`** — one small record per calendar day: how many events
 *     it holds, how many wall-clock minutes of it are booked, and which of
 *     five heat buckets that lands in.
 *
 * ## Why not the projection
 *
 * `resolveView("year", …)` returns real consecutive columns like every other
 * view, so the date helpers keep working. But feeding 365 columns to
 * `projectEvents` would build a `PlacedEvent` per instance, expand every
 * recurrence rule across a whole year (365 occurrences from one daily rule),
 * and hand the result to `selectionOrder`, the roving index, the keyboard walk
 * and the FLIP snapshot — every one of which is written for a week. All of that
 * to produce, in the end, one integer per day.
 *
 * A year view doesn't place events; it *counts* them. So it counts them, in one
 * pass over the store, and the placement machinery is left alone. See the
 * `resolveView` header for the same argument from the other side.
 *
 * ## The encoding, and why it's a wash rather than dots
 *
 * A day cell in a twelve-up mini-month is about 20px. That rules out dot
 * counts (three dots is the most that fits, and "3+" is where a real calendar's
 * interesting days start) and rules out bars (there is no room beside the date
 * number). What fits is the cell background itself, and a background can carry
 * a four-step ramp legibly at that size.
 *
 * So density is a **neutral tint ramp on the cell**, mixed from `--foreground`
 * toward transparent (`densityFill` below). Neutral, not the brand accent:
 * `--primary` is what the today badge is painted in, and a heat ramp in the
 * same hue would make a busy Tuesday look like a second today. And a mix in
 * `oklab` against a theme token rather than a hardcoded colour, for exactly the
 * reason `lib/event-palette.ts` derives its text colour that way — this has to
 * hold in fourteen themes and two schemes without anyone re-checking it.
 *
 * Colour is never the only channel: the day button's accessible name carries
 * the real count ("3 events"), so the ramp is a summary, not the information.
 *
 * ## What "busy" means
 *
 * Buckets are driven by **minutes**, not by event count. One eight-hour
 * offsite is a full day; three fifteen-minute standups are not, and a count
 * would rank them the other way round. `isBusy` decides what those minutes
 * are — an event explicitly marked free occupies the calendar but not the day
 * — and an all-day event books a whole nominal day.
 *
 * The floor keeps the two channels honest: a day holding only free events has
 * zero busy minutes but is not empty, so it renders at bucket 1 rather than
 * blank while its label says "2 events".
 */

import {
  addDays,
  daysBetween,
  displayDate,
  isBusy,
  minutesOfDate,
  MONTH_WEEKS,
  parseInstant,
  startOfLocalDay,
  startOfWeek,
  toDateOnlyString,
  YEAR_MONTHS,
  type CalEvent,
  type Instant,
} from "./calendar-types";
import { getRecurrenceEngine, type ExpandRecurrenceFn } from "./recurrence";
import { MINUTES_PER_DAY } from "./date-math";
import { plural } from "./event-text";

/* ── the grid ──────────────────────────────────────────────────────── */

/** One slot in a mini-month: a real local-midnight date, or a pad. */
export type YearCell = Date | null;

export interface YearMonth {
  /** 0 = January … 11 = December */
  index: number;
  /** local midnight on the 1st */
  first: Date;
  /** `MONTH_WEEKS` rows of 7; leading and trailing pads are `null` */
  weeks: YearCell[][];
}

/**
 * Twelve mini-months for `year`, each a fixed 6×7.
 *
 * ## Pads are empty, not adjacent-month days
 *
 * The month view dims the days either side of its month; a year view leaves
 * them out. Two reasons, and they only apply at this scale:
 *
 *  - **The same day would be drawn twice.** 31 January appears in January's
 *    grid and again in February's leading row. Each copy would carry the same
 *    density wash, and two identically-shaded cells three inches apart read as
 *    two different busy days rather than one.
 *  - **There is no room for a dimming step.** Adjacent-month dimming has to be
 *    distinguishable from the lowest heat bucket, and at 20px with a four-step
 *    ramp already in play it is not. Month view can afford it because the ramp
 *    isn't there.
 *
 * Fixed six rows so all twelve mini-months are the same height — a grid whose
 * tiles change size between February and March is a grid that jumps every time
 * you step a year.
 */
export function buildYearGrid(year: number, weekStartsOn = 1): YearMonth[] {
  return Array.from({ length: YEAR_MONTHS }, (_, index) => {
    const first = new Date(year, index, 1);
    // days in this month, without a leap-year branch
    const length = daysBetween(first, new Date(year, index + 1, 1));
    const gridStart = startOfWeek(first, weekStartsOn);
    const lead = daysBetween(gridStart, first);

    const weeks: YearCell[][] = [];
    for (let w = 0; w < MONTH_WEEKS; w++) {
      const row: YearCell[] = [];
      for (let c = 0; c < 7; c++) {
        const day = w * 7 + c - lead;
        row.push(day >= 0 && day < length ? addDays(first, day) : null);
      }
      weeks.push(row);
    }
    return { index, first, weeks };
  });
}

/**
 * The seven weekday-name slots a mini-month's header row needs, as dates.
 *
 * Returned as `Date`s rather than strings because this module never touches
 * `Intl` — the view formats them with the calendar's own locale. Any
 * week-aligned run of seven days does the job; January 2001 starts on a
 * Monday, so the offsets are stable and the year is irrelevant.
 */
export function weekdayColumns(weekStartsOn = 1): Date[] {
  const start = startOfWeek(new Date(2001, 0, 1), weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/* ── density ───────────────────────────────────────────────────────── */

/** Heat steps. `0` is an empty day; `4` is a day with nothing left in it. */
export type DensityBucket = 0 | 1 | 2 | 3 | 4;

/** How many non-empty steps the ramp has. */
export const DENSITY_LEVELS = 4;

/**
 * The reference "full day of meetings", in minutes.
 *
 * Eight hours, and deliberately NOT `dayEndMin - dayStartMin`: the geometry
 * prop says how much of the day the grid *draws* (a 0–24 calendar draws 24
 * hours), which has nothing to do with how much of it a person can be booked
 * for. Tying the ramp to the drawn window would make the default 0–24 calendar
 * report a packed 9-to-5 as a third full.
 */
export const FULL_DAY_MINUTES = 480;

/** What one day of the year holds. */
export interface DayLoad {
  /** events touching this day, all-day banners and free time included */
  count: number;
  /** wall-clock minutes of this day that are booked BUSY */
  minutes: number;
  /** which heat step to paint */
  bucket: DensityBucket;
}

/** An empty day. Shared, so a lookup miss allocates nothing. */
export const EMPTY_DAY: DayLoad = { count: 0, minutes: 0, bucket: 0 };

/**
 * Busy minutes → heat step, on quarters of a nominal day.
 *
 * Four steps because four is about the most a neutral tint ramp can hold at a
 * 20px cell without a legend to decode it, and because the boundaries people
 * actually feel are "a bit", "a morning", "most of it", "gone".
 */
export function densityBucket(
  minutes: number,
  fullDayMinutes: number = FULL_DAY_MINUTES,
): DensityBucket {
  if (!(minutes > 0)) return 0;
  const full = fullDayMinutes > 0 ? fullDayMinutes : FULL_DAY_MINUTES;
  const share = minutes / full;
  if (share >= 1) return 4;
  if (share >= 0.5) return 3;
  if (share >= 0.25) return 2;
  return 1;
}

export interface YearDensityOptions {
  /** first day to count, inclusive. Days outside the window are dropped. */
  start: Date;
  /** last day to count, EXCLUSIVE — midnight after the final day */
  end: Date;
  /** the zone the days are measured in; omit for the browser's */
  timeZone?: string;
  /** what counts as a full day; see {@link FULL_DAY_MINUTES} */
  fullDayMinutes?: number;
  /**
   * Recurrence expansion, the same seam `projectEvents` uses. Omit for the
   * registered engine; pass `false` to count each master exactly once, which
   * is what a host handing us pre-expanded instances wants.
   *
   * A year window is the widest expansion anything in the component asks for,
   * and it is the one place it's worth it: a weekly standup that shows on
   * every Monday is most of what a year heatmap has to say.
   */
  expand?: ExpandRecurrenceFn | false;
}

/**
 * Day loads for every day in `[start, end)`, keyed by `"YYYY-MM-DD"`.
 *
 * One pass over the store — including events that begin before the window and
 * end inside it — with each event's minutes split across the days it actually
 * covers. A day with nothing is simply absent from the map; see {@link loadOn}.
 */
export function densityByDay(
  events: readonly CalEvent[],
  opts: YearDensityOptions,
): Map<string, DayLoad> {
  const { start, end, timeZone, fullDayMinutes = FULL_DAY_MINUTES } = opts;
  const out = new Map<string, DayLoad>();
  const from = startOfLocalDay(start);
  const to = startOfLocalDay(end);
  if (daysBetween(from, to) <= 0) return out;

  /** Add to a day, if that day is inside the window. */
  const add = (day: Date, minutes: number) => {
    if (day.getTime() < from.getTime() || day.getTime() >= to.getTime()) return;
    const key = toDateOnlyString(day);
    const cur = out.get(key);
    if (cur) {
      cur.count += 1;
      cur.minutes += minutes;
    } else {
      out.set(key, { count: 1, minutes, bucket: 0 });
    }
  };

  const expand = opts.expand ?? getRecurrenceEngine();
  /* One day of slack at each end, exactly as the projection takes it: a span
     that starts the day before the window still covers days inside it, and an
     expansion never offered the occurrence would never be counted. */
  const range = { start: addDays(from, -1), end: addDays(to, 1) };

  const tally = (e: CalEvent, startAt: Instant, endAt: Instant) => {
    const startMs = parseInstant(startAt);
    const endMs = parseInstant(endAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return;
    // A busy event books minutes; a free one is still on the day. All-day
    // events are date-only calendar days and are never re-clocked by a zone.
    const busyMinutes = isBusy(e) ? fullDayMinutes : 0;

    if (e.allDay) {
      // exclusive end, and a backwards or equal one still covers its own day
      const first = startOfLocalDay(new Date(startMs));
      const span = Math.max(1, daysBetween(first, new Date(endMs)));
      for (let i = 0; i < span; i++) add(addDays(first, i), busyMinutes);
      return;
    }

    const s = displayDate(startMs, timeZone);
    const t = displayDate(endMs, timeZone);
    const spanDays = daysBetween(s, t);
    const sMin = minutesOfDate(s);
    const tMin = minutesOfDate(t);
    const day0 = startOfLocalDay(s);
    const busy = isBusy(e);
    if (spanDays <= 0) {
      add(day0, busy ? Math.max(0, tMin - sMin) : 0);
      return;
    }
    // Split across midnight in WALL-CLOCK minutes, never elapsed ms: an event
    // running through a changeover must not gain or lose an hour of "busy".
    add(day0, busy ? MINUTES_PER_DAY - sMin : 0);
    for (let i = 1; i < spanDays; i++) add(addDays(day0, i), busy ? MINUTES_PER_DAY : 0);
    // an event ending exactly at midnight touches no part of the final day
    if (tMin > 0) add(addDays(day0, spanDays), busy ? tMin : 0);
  };

  for (const e of events) {
    if (!e.rrule || expand === false) {
      tally(e, e.start, e.end);
      continue;
    }
    for (const occ of expand(e, range).occurrences) tally(e, occ.start, occ.end);
  }

  /* Bucket last, once per day rather than per event. The floor is the point:
     a day holding only free events has no busy minutes, and painting it blank
     while its label says "2 events" would make the two channels disagree. */
  for (const load of out.values())
    load.bucket = Math.max(
      load.count > 0 ? 1 : 0,
      densityBucket(load.minutes, fullDayMinutes),
    ) as DensityBucket;

  return out;
}

/** The load on one day. Never `undefined` — an absent day is an empty one. */
export function loadOn(
  density: ReadonlyMap<string, DayLoad>,
  day: Date,
): DayLoad {
  return density.get(toDateOnlyString(day)) ?? EMPTY_DAY;
}

/* ── the ramp, as CSS ──────────────────────────────────────────────── */

/**
 * How much `--foreground` each step mixes in, as a percentage.
 *
 * Not a linear ramp: perceived tint separation compresses as a wash gets
 * darker, so the steps widen. The top of the ramp stops at 26% because past
 * roughly a third the cell starts competing with the today badge for "the one
 * cell your eye lands on first", which is the one thing a year view must not
 * lose.
 */
export const DENSITY_MIX: readonly number[] = [0, 7, 13, 19, 26];

/**
 * The `background` for a heat step — `"transparent"` for an empty day.
 *
 * Tokens and `color-mix`, never a literal colour: this has to hold across
 * fourteen themes × two schemes, and the only value that tracks all of them is
 * the theme's own `--foreground`. Same discipline, and the same reason, as the
 * derived event text in `lib/event-palette.ts`.
 */
export function densityFill(bucket: DensityBucket): string {
  const mix = DENSITY_MIX[bucket] ?? 0;
  if (mix <= 0) return "transparent";
  return `color-mix(in oklab, var(--foreground) ${mix}%, transparent)`;
}

/**
 * How a day's load reads out loud — the second channel the colour is a summary
 * of. Deliberately the count and not the minutes: "4 events" is what someone
 * checking a year is asking, and "215 booked minutes" is not a sentence.
 */
export function describeLoad(load: DayLoad): string {
  if (load.count === 0) return "no events";
  return plural(load.count, "event");
}
