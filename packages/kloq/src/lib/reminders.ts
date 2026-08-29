/**
 * Reminders — pure, no React, no DOM, and deliberately **no delivery**.
 *
 * PLAN.md Tier 3 item 14 asks for "per-event alerts … and the seam for a host
 * to actually deliver them". The seam is the whole design here:
 *
 *   - `CalEvent.reminders` is data. It stores an *offset*, never a timestamp,
 *     because the event it hangs off can be dragged to a different day and a
 *     stored absolute time would quietly rot.
 *   - `reminderTimes` / `nextReminderAt` turn that offset into real epoch
 *     milliseconds against the event's own instant.
 *   - A host reads `nextReminderAt(event)` and owns the scheduling: a
 *     `setTimeout`, a service worker, a push channel, a cron on their server.
 *     The component never calls `Notification`, never holds a timer, and has
 *     no opinion about permission prompts — exactly like `onCommit` owns the
 *     network and `registerNetworkSim` owns the fake one.
 *
 * That split is not laziness. A calendar component that fires notifications
 * only works while it's mounted and the tab is open, which is the one
 * condition under which the user does not need reminding.
 *
 * ```ts
 * const next = nextReminderAt(event);           // { reminder, at } | null
 * if (next) setTimeout(fire, next.at - Date.now());
 * ```
 */

import { isDateOnly, parseInstant, type CalEvent, type Reminder } from "./calendar-types";
import { MINUTES_PER_DAY, MS_PER_MINUTE } from "./date-math";
export { MINUTES_PER_DAY };

/* -------------------------------------------------------------------------
 * Bounds
 * ---------------------------------------------------------------------- */

export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_WEEK = 10080;

/**
 * Four weeks either side. Google's own cap is 4 weeks (40320 minutes) and
 * the number needs *some* ceiling — an unbounded offset is a reminder that
 * fires in the wrong decade after a typo.
 */
export const MAX_MINUTES_BEFORE = 4 * MINUTES_PER_WEEK;

/**
 * How many alerts one event may carry. Also Google's limit, and the panel is
 * 320px wide — a list that can't be scrolled past five rows keeps the
 * hand-positioned card from growing off the bottom of the viewport.
 */
export const MAX_REMINDERS = 5;

/* -------------------------------------------------------------------------
 * Presets
 * ---------------------------------------------------------------------- */

export interface ReminderPreset {
  minutesBefore: number;
  label: string;
}

/**
 * The offsets offered by one tap, soonest-to-fire last. Same ladder every
 * calendar ships, because it's the set of answers people actually give.
 */
export const REMINDER_PRESETS: readonly ReminderPreset[] = [
  { minutesBefore: 0, label: "At time of event" },
  { minutesBefore: 5, label: "5 minutes before" },
  { minutesBefore: 10, label: "10 minutes before" },
  { minutesBefore: 15, label: "15 minutes before" },
  { minutesBefore: 30, label: "30 minutes before" },
  { minutesBefore: 60, label: "1 hour before" },
  { minutesBefore: MINUTES_PER_DAY, label: "1 day before" },
  { minutesBefore: MINUTES_PER_WEEK, label: "1 week before" },
];

/** What "Add reminder" adds when the user hasn't picked anything yet. */
export const DEFAULT_REMINDER: Reminder = { minutesBefore: 10 };

/* -------------------------------------------------------------------------
 * Normalisation
 * ---------------------------------------------------------------------- */

/**
 * A reminder in canonical form, or `null` if there isn't one in there.
 *
 * Whole minutes (a half-minute offset is noise, not intent), inside
 * ±`MAX_MINUTES_BEFORE`, and `method: "popup"` — the default — is dropped so
 * two reminders that mean the same thing compare equal in `normalizeReminders`.
 */
export function normalizeReminder(r: Reminder | null | undefined): Reminder | null {
  if (!r || typeof r.minutesBefore !== "number") return null;
  if (!Number.isFinite(r.minutesBefore)) return null;
  const minutes = Math.round(r.minutesBefore);
  if (Math.abs(minutes) > MAX_MINUTES_BEFORE) return null;
  return r.method && r.method !== "popup"
    ? { minutesBefore: minutes, method: r.method }
    : { minutesBefore: minutes };
}

/** Identity of a reminder for dedupe purposes: offset + method. */
const reminderKey = (r: Reminder) => `${r.minutesBefore}:${r.method ?? "popup"}`;

/**
 * Canonical list: normalised, deduped, sorted, capped at `MAX_REMINDERS`.
 *
 * Sorted by `minutesBefore` **ascending**, so the list reads in the order the
 * preset ladder does — "at time of event" first, "1 week before" last — which
 * is the reverse of firing order. Reading order wins here: the list is a form
 * control, and `nextReminderAt` does its own sorting on real times anyway.
 * Ties break on method so the order is total.
 */
export function normalizeReminders(
  list: readonly Reminder[] | undefined,
): Reminder[] {
  const seen = new Set<string>();
  const out: Reminder[] = [];
  for (const raw of list ?? []) {
    const r = normalizeReminder(raw);
    if (!r) continue;
    const key = reminderKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  out.sort(
    (a, b) =>
      a.minutesBefore - b.minutesBefore ||
      (a.method ?? "popup").localeCompare(b.method ?? "popup"),
  );
  return out.slice(0, MAX_REMINDERS);
}

/**
 * Add one reminder. Returns `null` when nothing would change — invalid, a
 * duplicate, or the list is already full — so the caller can skip the commit
 * entirely rather than pushing a no-op through undo/redo.
 */
export function addReminder(
  list: readonly Reminder[] | undefined,
  reminder: Reminder,
): Reminder[] | null {
  const r = normalizeReminder(reminder);
  if (!r) return null;
  const current = normalizeReminders(list);
  if (current.length >= MAX_REMINDERS) return null;
  if (current.some((x) => reminderKey(x) === reminderKey(r))) return null;
  return normalizeReminders([...current, r]);
}

/** Drop the reminder equal to `reminder` (offset + method). */
export function removeReminder(
  list: readonly Reminder[] | undefined,
  reminder: Reminder,
): Reminder[] {
  const r = normalizeReminder(reminder);
  const current = normalizeReminders(list);
  if (!r) return current;
  return current.filter((x) => reminderKey(x) !== reminderKey(r));
}

/**
 * Replace the reminder at `index` of the canonical list. Returns `null` when
 * the index is out of range or the replacement would collide with another
 * entry — again, nothing to commit.
 */
export function replaceReminder(
  list: readonly Reminder[] | undefined,
  index: number,
  next: Reminder,
): Reminder[] | null {
  const current = normalizeReminders(list);
  if (index < 0 || index >= current.length) return null;
  const r = normalizeReminder(next);
  if (!r) return null;
  if (reminderKey(current[index]) === reminderKey(r)) return null;
  if (current.some((x, i) => i !== index && reminderKey(x) === reminderKey(r)))
    return null;
  const copy = [...current];
  copy[index] = r;
  return normalizeReminders(copy);
}

/* -------------------------------------------------------------------------
 * Human text
 * ---------------------------------------------------------------------- */

export type ReminderUnit = "minutes" | "hours" | "days" | "weeks";

export const REMINDER_UNITS: readonly { unit: ReminderUnit; minutes: number }[] = [
  { unit: "minutes", minutes: 1 },
  { unit: "hours", minutes: MINUTES_PER_HOUR },
  { unit: "days", minutes: MINUTES_PER_DAY },
  { unit: "weeks", minutes: MINUTES_PER_WEEK },
];

/**
 * The largest unit that divides `minutes` exactly — how the custom control
 * re-opens on a value it didn't author, and what `describeReminder` says.
 *
 * 90 minutes stays "90 minutes" rather than becoming "1.5 hours": a reminder
 * is an integer amount of a unit, and rounding it to say something prettier
 * would be describing a different reminder.
 */
export function splitReminderUnit(minutes: number): {
  amount: number;
  unit: ReminderUnit;
} {
  const abs = Math.abs(Math.round(minutes));
  let best = REMINDER_UNITS[0];
  for (const u of REMINDER_UNITS) {
    if (abs !== 0 && abs % u.minutes === 0) best = u;
  }
  return { amount: abs / best.minutes, unit: best.unit };
}

const singular: Record<ReminderUnit, string> = {
  minutes: "minute",
  hours: "hour",
  days: "day",
  weeks: "week",
};

/** "10 minutes", "1 hour", "2 weeks" — the amount half of the label. */
export function formatReminderOffset(minutes: number): string {
  const { amount, unit } = splitReminderUnit(minutes);
  return `${amount} ${amount === 1 ? singular[unit] : unit}`;
}

export interface DescribeReminderOptions {
  /** Append " · email" for a non-default delivery method. Default `false`. */
  withMethod?: boolean;
}

/**
 * "10 minutes before" / "At time of event" / "5 minutes after".
 *
 * A negative offset is a real thing to want (a "how did it go?" nudge), so it
 * reads as "after" rather than as a minus sign in front of a duration.
 */
export function describeReminder(
  reminder: Reminder,
  opts: DescribeReminderOptions = {},
): string {
  const r = normalizeReminder(reminder) ?? { minutesBefore: 0 };
  const base =
    r.minutesBefore === 0
      ? "At time of event"
      : `${formatReminderOffset(r.minutesBefore)} ${r.minutesBefore > 0 ? "before" : "after"}`;
  return opts.withMethod && r.method === "email" ? `${base} · email` : base;
}

/**
 * The collapsed row's text: the single reminder, or a count once there's more
 * than one — "10 minutes before" vs "3 reminders".
 */
export function describeReminders(
  list: readonly Reminder[] | undefined,
  opts: DescribeReminderOptions = {},
): string {
  const rs = normalizeReminders(list);
  if (rs.length === 0) return "No reminders";
  if (rs.length === 1) return describeReminder(rs[0], opts);
  return `${rs.length} reminders`;
}

/* -------------------------------------------------------------------------
 * Custom input parsing
 * ---------------------------------------------------------------------- */

/**
 * "15" + "minutes" → 15. `null` for anything that isn't a whole positive
 * amount inside the bound, so a half-typed field commits nothing.
 */
export function parseReminderAmount(
  raw: string,
  unit: ReminderUnit,
): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  const per = REMINDER_UNITS.find((u) => u.unit === unit)?.minutes ?? 1;
  const minutes = Number(trimmed) * per;
  if (minutes > MAX_MINUTES_BEFORE) return null;
  return minutes;
}

/* -------------------------------------------------------------------------
 * Fire times — the seam
 * ---------------------------------------------------------------------- */

/** A reminder resolved against a specific event. `at` is epoch milliseconds. */
export interface ReminderOccurrence {
  reminder: Reminder;
  /** epoch ms this reminder is due */
  at: number;
}

/** The instant a reminder hangs off: the event's start. */
type RemindableEvent = Pick<CalEvent, "start"> & {
  reminders?: readonly Reminder[];
};

/**
 * Epoch ms the event itself begins, or `NaN` if its instant is unparseable.
 *
 * An all-day event's date-only start resolves to LOCAL midnight (that's what
 * `parseInstant` does), so "1 day before" on an all-day event means midnight
 * the previous day. Hosts that want the Google behaviour — all-day alerts at
 * a fixed hour of the morning — should offset from this, which is why the
 * base is exposed rather than hidden inside the arithmetic.
 */
export function reminderBaseTime(event: RemindableEvent): number {
  return parseInstant(event.start);
}

/** Is the base an all-day (date-only) instant? Useful for host-side policy. */
export function isAllDayBase(event: RemindableEvent): boolean {
  return isDateOnly(event.start);
}

/**
 * Every reminder on `event` as a real time, earliest first.
 *
 * `reminders` defaults to the event's own list; passing one explicitly is how
 * a host applies a *calendar-level default* to an event that carries none
 * without writing it into the event.
 */
export function reminderTimes(
  event: RemindableEvent,
  reminders: readonly Reminder[] | undefined = event.reminders,
): ReminderOccurrence[] {
  const base = reminderBaseTime(event);
  if (Number.isNaN(base)) return [];
  return normalizeReminders(reminders)
    .map((reminder) => ({
      reminder,
      at: base - reminder.minutesBefore * MS_PER_MINUTE,
    }))
    .sort((a, b) => a.at - b.at || a.reminder.minutesBefore - b.reminder.minutesBefore);
}

/**
 * The next reminder due after `now`, or `null` when there is none left.
 *
 * Strictly after: a reminder due exactly now has already come due, and
 * re-reporting it is how a naive host loops forever on a zero-delay timer.
 *
 * This is the entire delivery seam. Nothing schedules it here.
 */
export function nextReminderAt(
  event: RemindableEvent,
  reminders: readonly Reminder[] | undefined = event.reminders,
  now: Date | number = Date.now(),
): ReminderOccurrence | null {
  const t = typeof now === "number" ? now : now.getTime();
  for (const occ of reminderTimes(event, reminders)) {
    if (occ.at > t) return occ;
  }
  return null;
}

/**
 * The next reminder due across a whole calendar — what a host actually arms
 * one timer against, rather than one timer per event.
 */
export function nextReminderAcross(
  events: readonly CalEvent[],
  now: Date | number = Date.now(),
  defaults?: readonly Reminder[],
): (ReminderOccurrence & { event: CalEvent }) | null {
  let best: (ReminderOccurrence & { event: CalEvent }) | null = null;
  for (const event of events) {
    const occ = nextReminderAt(event, event.reminders ?? defaults, now);
    if (occ && (!best || occ.at < best.at)) best = { ...occ, event };
  }
  return best;
}
