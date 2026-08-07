/**
 * Deterministic event generators for the performance benchmarks.
 *
 * Not test fixtures and not seeds for the demo: these exist to answer "what
 * does this cost at 50k events", so the only thing that matters is that they
 * are (a) reproducible run to run, and (b) shaped like a real calendar rather
 * than like a benchmark that flatters us.
 *
 * "Shaped like a real calendar" means the important thing: **most events are
 * not on screen.** A year of events with one visible week means ~2% of the
 * store overlaps the view, and a projection that walks all of it is doing 98%
 * wasted work. Generating everything inside the visible week instead would
 * measure a case that never happens and hide the one that does.
 */

import { formatInstant, type CalEvent } from "../lib/calendar-types";

const COLORS = ["blue", "violet", "emerald", "amber", "rose"] as const;

/** mulberry32 — tiny, seeded, and good enough to be uncorrelated. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeedOptions {
  /** how many events */
  count: number;
  /** the day the spread is centred on */
  anchor: Date;
  /** total span in days the events are scattered over (default one year) */
  spreadDays?: number;
  /** fraction that are all-day (default 5%) */
  allDayRatio?: number;
  /** fraction that carry an RRULE (default 0 — recurrence is measured apart) */
  recurringRatio?: number;
  /**
   * Fraction of timed events that run past midnight (default 0).
   *
   * The projection places one of those PER DAY it touches, so this is the knob
   * that says what splitting actually costs. Kept at 0 by default so every
   * other benchmark keeps measuring the same calendar it always did.
   */
  crossMidnightRatio?: number;
  seed?: number;
}

/**
 * `count` events scattered uniformly over `spreadDays` around `anchor`.
 *
 * Times land on quarter hours between 07:00 and 20:00 with 15–120 minute
 * durations; all-day events run 1–3 days. Ids are stable (`e0`, `e1`, …) so a
 * profile can be diffed across runs.
 */
export function seedEvents({
  count,
  anchor,
  spreadDays = 365,
  allDayRatio = 0.05,
  recurringRatio = 0,
  crossMidnightRatio = 0,
  seed = 1,
}: SeedOptions): CalEvent[] {
  const rand = rng(seed);
  const out: CalEvent[] = [];
  const half = Math.floor(spreadDays / 2);
  for (let i = 0; i < count; i++) {
    const dayOffset = Math.floor(rand() * spreadDays) - half;
    const day = new Date(anchor);
    day.setDate(day.getDate() + dayOffset);
    day.setHours(0, 0, 0, 0);
    const color = COLORS[Math.floor(rand() * COLORS.length)];
    const allDay = rand() < allDayRatio;
    if (allDay) {
      const span = 1 + Math.floor(rand() * 3);
      const end = new Date(day);
      end.setDate(end.getDate() + span);
      out.push({
        id: `e${i}`,
        title: `Event ${i}`,
        color,
        allDay: true,
        start: dateOnly(day),
        end: dateOnly(end),
      });
      continue;
    }
    // guarded so a zero ratio consumes NO random number: the generator is a
    // sequence, and drawing one extra value would give every other benchmark
    // a different calendar and quietly invalidate every before/after compare
    const crosses = crossMidnightRatio > 0 && rand() < crossMidnightRatio;
    // 21:00–23:45 into the small hours: two segments, sometimes three
    const startMin = crosses
      ? 21 * 60 + Math.floor(rand() * 12) * 15
      : 7 * 60 + Math.floor(rand() * 52) * 15;
    const durMin = crosses
      ? 120 + Math.floor(rand() * 24) * 15
      : 15 + Math.floor(rand() * 8) * 15;
    const start = new Date(day);
    start.setMinutes(startMin);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + durMin);
    out.push({
      id: `e${i}`,
      title: `Event ${i}`,
      color,
      start: formatInstant(start),
      end: formatInstant(end),
      ...(rand() < recurringRatio ? { rrule: "FREQ=WEEKLY;COUNT=52" } : {}),
    });
  }
  return out;
}

/**
 * `count` timed events all on `day`, deliberately overlapping.
 *
 * The pathological input for `layoutDay`: every event starts inside the
 * previous one's span, so the sweep never breaks a cluster and the greedy
 * column scan (`colEnds.findIndex`) is O(columns) per event on a cluster with
 * O(n) columns. This is the shape that turns clustering quadratic.
 */
export function seedOverlappingDay(
  count: number,
  day: Date,
  seed = 7,
): CalEvent[] {
  const rand = rng(seed);
  const base = new Date(day);
  base.setHours(0, 0, 0, 0);
  const out: CalEvent[] = [];
  for (let i = 0; i < count; i++) {
    // starts creep forward across the day, durations are long enough that
    // everything near in the sequence overlaps
    const startMin = Math.floor((i / count) * 900) + Math.floor(rand() * 15);
    const durMin = 60 + Math.floor(rand() * 240);
    const start = new Date(base);
    start.setMinutes(startMin);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + durMin);
    out.push({
      id: `o${i}`,
      title: `Overlap ${i}`,
      color: COLORS[i % COLORS.length],
      start: formatInstant(start),
      end: formatInstant(end),
    });
  }
  return out;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateOnly = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
