/**
 * The *pure* work each view does inside its own render, measured apart from
 * React.
 *
 * These functions are not the projection — they are what `week-grid.tsx` and
 * `month-view.tsx` recompute on every commit (a drop, an undo, a colour
 * change, a selection). React reconciliation sits on top and can't be measured
 * without a DOM, but this half is real, it is on the same critical path, and
 * it is where the two super-linear shapes in the render path lived.
 */

import { bench, describe } from "vitest";
import { resolveView } from "../lib/calendar-types";
import { projectEvents } from "../lib/projection";
import { bucketByDay, layoutDay } from "../lib/overlap";
import { hiddenOn, layoutMonth } from "../lib/month-grid";
import { chipLabel } from "../calendar/month-view";
import { seedEvents } from "./seed";

const ANCHOR = new Date(2026, 7, 12);
const SCALES = [1_000, 10_000, 50_000] as const;
const week = resolveView("week", 1, ANCHOR);
const month = resolveView("month", 1, ANCHOR);

/* ── week grid: the per-column layout pass ───────────────────────────── */

describe("week-grid layout pass — bucketed (current)", () => {
  for (const n of SCALES) {
    const timed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), week)
      .timed;
    bench(`${n} events (${timed.length} blocks)`, () => {
      const columns = bucketByDay(timed, week.dayCount);
      const layouts = new Map<string, { col: number; cols: number }>();
      for (let day = 0; day < week.dayCount; day++) {
        for (const [id, l] of layoutDay(columns[day])) layouts.set(id, l);
      }
    });
  }
});

describe("week-grid layout pass — per-column filter (previous)", () => {
  for (const n of SCALES) {
    const timed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), week)
      .timed;
    bench(`${n} events (${timed.length} blocks)`, () => {
      const layouts = new Map<string, { col: number; cols: number }>();
      for (let day = 0; day < week.dayCount; day++) {
        const col = timed.filter((e) => e.dayIndex === day);
        for (const [id, l] of layoutDay(col)) layouts.set(id, l);
      }
      // the render loop filtered a second time
      for (let day = 0; day < week.dayCount; day++)
        timed.filter((e) => e.dayIndex === day);
    });
  }
});

/* ── week grid: the selection lookup ─────────────────────────────────── */

describe("week-grid selection lookup — Map (current)", () => {
  for (const n of SCALES) {
    const timed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), week)
      .timed;
    const ids = timed.map((e) => e.id); // ⌘A: everything visible is selected
    bench(`${n} events (${timed.length} selected)`, () => {
      const index = new Map<string, number>();
      for (let i = 0; i < ids.length; i++) index.set(ids[i], i + 1);
      let acc = 0;
      for (const e of timed) acc += index.has(e.id) ? index.get(e.id)! : 0;
      void acc;
    });
  }
});

describe("week-grid selection lookup — Array.includes (previous)", () => {
  for (const n of SCALES) {
    const timed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), week)
      .timed;
    const ids = timed.map((e) => e.id);
    bench(`${n} events (${timed.length} selected)`, () => {
      let acc = 0;
      for (const e of timed)
        acc += ids.includes(e.id) ? ids.indexOf(e.id) + 1 : 0;
      void acc;
    });
  }
});

/* ── month: the `+N more` popover children ───────────────────────────── */

describe("month `+N more` — eager hidden lists + labels (previous)", () => {
  for (const n of SCALES) {
    const placed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), month)
      .all;
    const layout = layoutMonth(placed, { dayCount: month.dayCount, slots: 3 });
    bench(`${n} events`, () => {
      let chars = 0;
      for (let d = 0; d < month.dayCount; d++) {
        if (layout.overflow[d] === 0) continue;
        for (const e of hiddenOn(layout, d))
          chars += chipLabel(e, month.days[d]).length;
      }
      void chars;
    });
  }
});

describe("month `+N more` — lazy (current: only when a popover is open)", () => {
  for (const n of SCALES) {
    const placed = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), month)
      .all;
    const layout = layoutMonth(placed, { dayCount: month.dayCount, slots: 3 });
    bench(`${n} events`, () => {
      let chars = 0;
      // closed popovers contribute only their own count
      for (let d = 0; d < month.dayCount; d++) chars += layout.overflow[d];
      void chars;
    });
  }
});
