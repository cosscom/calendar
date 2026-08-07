/**
 * Time primitives shared across contexts.
 *
 * The vocabulary matches `packages/kloq`'s `CalEvent`: a timed event is a pair
 * of offset-qualified instants (`"2026-08-07T09:00:00+01:00"`), an all-day
 * event is a pair of date-only instants (`"2026-08-07"`) whose **end is
 * exclusive** (RFC 5545's date-only `DTEND` convention). Keeping the two
 * shapes distinguishable at the type level is what stops "is the end
 * inclusive?" from becoming a per-call-site question.
 */

/** `"2026-08-07T09:00:00+01:00"` — an instant with the offset in force at it. */
export type Instant = string;

/** `"2026-08-07"` — a calendar date with no time and no zone. */
export type DateOnly = string;

/** A half-open interval `[start, end)` of absolute time. */
export interface Interval {
  readonly start: Date;
  readonly end: Date;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a date-only instant — i.e. the all-day arm of the union. */
export const isDateOnly = (value: string): value is DateOnly =>
  DATE_ONLY.test(value);

/** Parse either instant flavour to a `Date`. Date-only parses as UTC midnight. */
export const parseInstant = (value: Instant | DateOnly): Date => {
  const d = new Date(isDateOnly(value) ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Not a parseable instant: ${value}`);
  }
  return d;
};

/** `"2026-08-07"` for a `Date`, in UTC. */
export const toDateOnly = (d: Date): DateOnly => d.toISOString().slice(0, 10);

/** The date-only instant `days` after `value` — how an exclusive end is built. */
export const dateOnlyAfter = (value: DateOnly, days = 1): DateOnly => {
  const d = parseInstant(value);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateOnly(d);
};

/** Half-open overlap test: do `[a.start, a.end)` and `[b.start, b.end)` intersect? */
export const overlaps = (a: Interval, b: Interval): boolean =>
  a.start < b.end && b.start < a.end;

/** Injectable clock, so domain and application code never reads the wall clock directly. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
