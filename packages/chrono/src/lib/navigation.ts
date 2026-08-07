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
  startOfLocalDay,
  viewKind,
  type ChronoView,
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
  view: ChronoView,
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
 * Only month differs: `Today` there means "this month", and the anchor is
 * normalised to the 1st exactly like a step is.
 */
export function todayAnchor(view: ChronoView, now: Date = new Date()): Date {
  const today = startOfLocalDay(now);
  return viewKind(view) === "month"
    ? new Date(today.getFullYear(), today.getMonth(), 1)
    : today;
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
 */
export function formatViewTitle(
  view: Pick<ViewDescriptor, "kind" | "days" | "month">,
  locale?: string,
): string {
  const l = locale ?? "en-US";
  const days = view.days;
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
export function stepLabel(view: ChronoView, dir: StepDirection): string {
  const kind = viewKind(view);
  const unit =
    kind === "days"
      ? `${Math.max(1, Math.round(view as number))} days`
      : kind === "agenda"
        ? `${AGENDA_DAYS} days`
        : kind;
  return `${dir < 0 ? "Previous" : "Next"} ${unit}`;
}
