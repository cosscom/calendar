/**
 * navigation — stepping the visible range, and naming it.
 *
 * All pure, all local-time, and all deliberately outside the component: the
 * anchor date is a value, so `‹`, `›`, `Today`, `←`/`→`, `PageUp`/`PageDown`
 * and a controlled `onDateChange` consumer are all the same one function.
 *
 * Two rules the rest of the calendar depends on:
 *
 *  - **A step moves by the view's own unit.** Day → a day, n-day → n days,
 *    week → a week, month → a *calendar* month, agenda → an agenda page.
 *    Adding 30 days to a month view would drift off the 1st within a year.
 *  - **A month anchor is normalised to the 1st.** `resolveView` only reads
 *    the anchor's month, so keeping the day-of-month around is dead state
 *    that makes Jan 31 → Feb 31 → Mar 3 style bugs possible. Stepping from
 *    the 1st can't overflow.
 */

import {
  AGENDA_DAYS,
  addDays,
  daysBetween,
  startOfLocalDay,
  viewKind,
  type KloqView,
  type ViewDescriptor,
} from "./calendar-types";

/** Direction of travel. `-1` is back, `1` is forward — no zero step. */
export type StepDirection = -1 | 1;

/**
 * The anchor date one step of `view` away from `date`.
 *
 * Returns a fresh local-midnight `Date`; never mutates the input. For a month
 * view the result is always the 1st (see the header note).
 */
export function stepAnchor(
  view: KloqView,
  date: Date,
  dir: StepDirection,
  n?: number,
): Date {
  const kind = viewKind(view);
  const from = startOfLocalDay(date);
  switch (kind) {
    case "day":
      return addDays(from, dir);
    case "week":
      return addDays(from, dir * 7);
    case "agenda":
      return addDays(from, dir * AGENDA_DAYS);
    case "month":
      // day 1 of the neighbouring month — `new Date(y, m ± 1, 1)` handles the
      // year rollover in both directions without any month arithmetic here
      return new Date(from.getFullYear(), from.getMonth() + dir, 1);
    case "year":
      // 1 January of the neighbouring year, for the same reason a month
      // normalises to the 1st: `resolveView` only reads the anchor's year, so
      // keeping a month and a day-of-month around is dead state, and stepping
      // from 29 February would land on 1 March three years in four
      return new Date(from.getFullYear() + dir, 0, 1);
    case "days":
    default: {
      // step by the view's own width, so pages tile rather than overlap
      const width = Math.max(1, Math.round(n ?? (view as number)));
      return addDays(from, dir * width);
    }
  }
}

/**
 * The anchor a view should sit on to show *today*.
 *
 * Month and year differ: `Today` there means "this month" / "this year", and
 * the anchor is normalised to the 1st exactly like a step is.
 */
export function todayAnchor(view: KloqView, now: Date = new Date()): Date {
  const today = startOfLocalDay(now);
  const kind = viewKind(view);
  if (kind === "month")
    return new Date(today.getFullYear(), today.getMonth(), 1);
  if (kind === "year") return new Date(today.getFullYear(), 0, 1);
  return today;
}

/** The visible range: `[start, end)`, end being midnight after the last column. */
export function rangeOfView(view: Pick<ViewDescriptor, "days">): {
  start: Date;
  end: Date;
} {
  const days = view.days;
  if (!days.length) {
    const now = startOfLocalDay(new Date());
    return { start: now, end: now };
  }
  return {
    start: startOfLocalDay(days[0]),
    end: addDays(startOfLocalDay(days[days.length - 1]), 1),
  };
}

const monthYear = (d: Date, locale?: string) =>
  d.toLocaleDateString(locale ?? "en-US", { month: "long", year: "numeric" });

/**
 * The title over the range — what the top bar says you're looking at.
 *
 * Month view names its month even though the grid shows a few days either
 * side of it (that's what the dimming is for). Every other view names the
 * span, collapsing the parts the two ends share:
 *
 *   same month   → `February 2026`
 *   same year    → `Feb – Mar 2026`
 *   spans years  → `Dec 2025 – Jan 2026`
 *   single day   → `Thursday, February 12, 2026`
 *   year         → `2026`
 *
 * A year names its year rather than falling through to the span rule, which
 * would say "Jan – Dec 2026" — technically true, and nothing anyone calls a
 * year view.
 */
export function formatViewTitle(
  view: Pick<ViewDescriptor, "kind" | "days" | "month" | "year">,
  locale?: string,
): string {
  const l = locale ?? "en-US";
  const days = view.days;
  if (view.kind === "year" && view.year)
    return view.year.toLocaleDateString(l, { year: "numeric" });
  if (!days.length) return "";
  if (view.kind === "month" && view.month) return monthYear(view.month, l);
  const first = days[0];
  const last = days[days.length - 1];
  if (days.length === 1)
    return first.toLocaleDateString(l, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  if (first.getFullYear() === last.getFullYear()) {
    if (first.getMonth() === last.getMonth()) return monthYear(first, l);
    const a = first.toLocaleDateString(l, { month: "short" });
    const b = last.toLocaleDateString(l, { month: "short" });
    return `${a} – ${b} ${last.getFullYear()}`;
  }
  const a = first.toLocaleDateString(l, { month: "short", year: "numeric" });
  const b = last.toLocaleDateString(l, { month: "short", year: "numeric" });
  return `${a} – ${b}`;
}

/**
 * "Previous week" / "Next month" — the accessible name on the ‹ › buttons.
 * A bare chevron labelled "Previous" tells a screen-reader user nothing about
 * how far they're about to move.
 */
export function stepLabel(view: KloqView, dir: StepDirection): string {
  const kind = viewKind(view);
  const unit =
    kind === "days"
      ? `${Math.max(1, Math.round(view as number))} days`
      : kind === "agenda"
        ? `${AGENDA_DAYS} days`
        : kind;
  return `${dir < 0 ? "Previous" : "Next"} ${unit}`;
}

/* ────────────────────────────────────────────────────────────────────
   ISO 8601 week numbers.

   `<Kloq showWeekNumbers>` puts these in the header row's gutter corner. They
   are ISO, and deliberately NOT "the nth week since 1 January": ISO weeks
   always start on Monday, week 1 is the week containing the first Thursday of
   the year, and the last days of December can therefore be week 1 of the NEXT
   year (and the first days of January week 52 or 53 of the previous one).

   That is not a quirk to paper over — it is what every European calendar,
   payroll system and sprint board means by "week 32", and a home-grown
   `ceil(dayOfYear / 7)` disagrees with all of them for a few days each year,
   silently.

   Independent of `weekStartsOn` on purpose: ISO week 32 is ISO week 32
   whichever column a host chooses to draw first.
   ──────────────────────────────────────────────────────────────────── */

/**
 * The Thursday of `d`'s ISO week — the pivot the whole scheme turns on, since
 * an ISO week belongs to whichever year its Thursday falls in.
 */
function isoThursday(d: Date): Date {
  const out = startOfLocalDay(d);
  // Sunday is 0 from `getDay()` but day 7 in ISO terms
  const iso = out.getDay() === 0 ? 7 : out.getDay();
  return addDays(out, 4 - iso);
}

/** The ISO 8601 week number of `d`, 1–53. */
export function isoWeek(d: Date): number {
  const thursday = isoThursday(d);
  const jan1 = new Date(thursday.getFullYear(), 0, 1);
  /* Whole weeks from 1 January to this week's Thursday, plus one. The first
     Thursday of a year is 0–6 days after 1 January, so it always lands in
     week 1; every later Thursday is a further multiple of 7 away. Counted in
     calendar days rather than milliseconds, so a DST changeover in between
     can't shave a week off. */
  return Math.floor(daysBetween(jan1, thursday) / 7) + 1;
}

/**
 * The ISO week-numbering year of `d` — usually `getFullYear()`, but not in the
 * few days at either end of a year that belong to a neighbouring week.
 */
export function isoWeekYear(d: Date): number {
  return isoThursday(d).getFullYear();
}

/* ────────────────────────────────────────────────────────────────────
   What the arrow keys move by.
   ──────────────────────────────────────────────────────────────────── */

/**
 * `<Kloq navigationKeys>`.
 *
 *  - `"range"` (default) — `←`/`→` step a whole visible range: a week in week
 *    view, a month in month view, a year in year view. What a calendar app
 *    usually does, and what the ‹ › chevrons always do.
 *  - `"day"` — `←`/`→` always move exactly one day, whatever the view. What
 *    people who navigate by keyboard tend to want, because it makes the arrows
 *    a cursor rather than a pager.
 *
 * Only the ARROWS. `PageUp`/`PageDown` always step the range — they mean
 * "page" everywhere else on the web, and leaving them alone means the setting
 * takes something away without taking anything away.
 */
export type NavigationKeys = "range" | "day";
