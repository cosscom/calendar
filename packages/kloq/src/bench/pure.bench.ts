/**
 * The pure layer, measured.
 *
 * Run: `npm run bench -w kloq` (vitest `bench`, separate config so the normal
 * `vitest run` suite is untouched).
 *
 * What's here and why:
 *
 *  - `projectEvents` at 1k / 10k / 50k for week, month and agenda — the
 *    function every view change runs, over a store where most events are NOT
 *    on screen. That ratio is the whole point (see `seed.ts`).
 *  - `layoutDay` on a heavily-overlapping day — the only super-linear shape
 *    in the codebase.
 *  - `layoutMonth` packing and `groupAgenda` grouping, fed a realistic
 *    projection rather than a synthetic one.
 *  - A `projectEvents` variant with recurring masters, because the `expand`
 *    seam runs per event per projection and is the obvious suspect.
 */

import { bench, describe } from "vitest";
import { resolveView } from "../lib/calendar-types";
import { projectEvents } from "../lib/projection";
import { layoutDay } from "../lib/overlap";
import { layoutMonth } from "../lib/month-grid";
import { groupAgenda } from "../lib/agenda";
import { seedEvents, seedOverlappingDay } from "./seed";

/** Fixed anchor so every run measures the same calendar. */
const ANCHOR = new Date(2026, 7, 12);
const SCALES = [1_000, 10_000, 50_000] as const;

const week = resolveView("week", 1, ANCHOR);
const month = resolveView("month", 1, ANCHOR);
const agenda = resolveView("agenda", 1, ANCHOR);

const stores = new Map<number, ReturnType<typeof seedEvents>>();
for (const n of SCALES) stores.set(n, seedEvents({ count: n, anchor: ANCHOR }));

describe("projectEvents — week (7 columns)", () => {
  for (const n of SCALES) {
    const events = stores.get(n)!;
    bench(`${n} events`, () => {
      projectEvents(events, week);
    });
  }
});

/* Cross-midnight splitting: the same store, but a fifth of its timed events
   run past midnight and are therefore placed twice. The delta against the week
   benchmark above is what the split costs — extra placements, not extra
   per-event work. */
const nightStores = new Map<number, ReturnType<typeof seedEvents>>();
for (const n of SCALES)
  nightStores.set(
    n,
    seedEvents({ count: n, anchor: ANCHOR, crossMidnightRatio: 0.2 }),
  );

describe("projectEvents — week, 20% crossing midnight", () => {
  for (const n of SCALES) {
    const events = nightStores.get(n)!;
    bench(`${n} events`, () => {
      projectEvents(events, week);
    });
  }
});

describe("projectEvents — month (42 columns)", () => {
  for (const n of SCALES) {
    const events = stores.get(n)!;
    bench(`${n} events`, () => {
      projectEvents(events, month);
    });
  }
});

describe("projectEvents — agenda", () => {
  for (const n of SCALES) {
    const events = stores.get(n)!;
    bench(`${n} events`, () => {
      projectEvents(events, agenda);
    });
  }
});

describe("projectEvents — with a display timezone", () => {
  for (const n of SCALES) {
    const events = stores.get(n)!;
    bench(`${n} events`, () => {
      projectEvents(events, week, { timeZone: "Asia/Tokyo" });
    });
  }
});

describe("projectEvents — 10% recurring masters", () => {
  for (const n of SCALES) {
    const events = seedEvents({
      count: n,
      anchor: ANCHOR,
      recurringRatio: 0.1,
    });
    bench(`${n} events`, () => {
      projectEvents(events, week);
    });
  }
});

/**
 * Attribution for the line above: the SAME store with expansion switched off.
 * The gap between the two is what `lib/recurrence`'s `expand` seam costs, and
 * nothing else.
 */
describe("projectEvents — 10% recurring masters, expansion OFF", () => {
  for (const n of SCALES) {
    const events = seedEvents({
      count: n,
      anchor: ANCHOR,
      recurringRatio: 0.1,
    });
    bench(`${n} events`, () => {
      projectEvents(events, week, { expand: false });
    });
  }
});

describe("layoutDay — one heavily-overlapping day", () => {
  for (const n of [100, 500, 2_000, 10_000] as const) {
    const day = projectEvents(seedOverlappingDay(n, ANCHOR), week).timed;
    bench(`${n} events (${day.length} placed)`, () => {
      layoutDay(day);
    });
  }
});

describe("layoutMonth — packing", () => {
  for (const n of SCALES) {
    const placed = projectEvents(stores.get(n)!, month).all;
    bench(`${n} events (${placed.length} placed)`, () => {
      layoutMonth(placed, { dayCount: month.dayCount, slots: 3 });
    });
  }
});

describe("groupAgenda", () => {
  for (const n of SCALES) {
    const placed = projectEvents(stores.get(n)!, agenda).all;
    bench(`${n} events (${placed.length} placed)`, () => {
      groupAgenda(placed, agenda);
    });
  }
});
