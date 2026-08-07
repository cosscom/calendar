/**
 * How many DOM nodes each view would actually mount at scale.
 *
 * Not a benchmark — a *census*, and the evidence the virtualization decision
 * turns on. Written as a test so it runs in the normal suite and can never
 * silently stop being true; the assertions are deliberately loose bounds, and
 * the numbers themselves are printed for the report.
 *
 * The finding, in one line: **the month view is already bounded** (the `+N
 * more` overflow caps chips at `42 cells × slots`), the agenda view is bounded
 * by its own day window, and the week grid is the only surface whose DOM count
 * grows with the store.
 */

import { describe, expect, it } from "vitest";
import { resolveView } from "../lib/calendar-types";
import { projectEvents } from "../lib/projection";
import { layoutMonth } from "../lib/month-grid";
import { groupAgenda } from "../lib/agenda";
import { seedEvents } from "./seed";

const ANCHOR = new Date(2026, 7, 12);
const SCALES = [1_000, 10_000, 50_000] as const;

describe("DOM census at scale", () => {
  it("month chips are bounded by cells × slots, not by store size", () => {
    const month = resolveView("month", 1, ANCHOR);
    const rows: string[] = [];
    for (const n of SCALES) {
      const placed = projectEvents(
        seedEvents({ count: n, anchor: ANCHOR }),
        month,
      ).all;
      const layout = layoutMonth(placed, {
        dayCount: month.dayCount,
        slots: 3,
      });
      const more = layout.overflow.filter((o) => o > 0).length;
      rows.push(
        `  ${n} events → ${placed.length} placed, ${layout.chips.length} chips, ${more} "+N more" buttons`,
      );
      // 42 cells × 3 slots is the ceiling, whatever the store holds
      expect(layout.chips.length).toBeLessThanOrEqual(
        month.dayCount * 3,
      );
    }
    console.log("month view:\n" + rows.join("\n"));
  });

  it("week grid mounts one block per placed timed event — unbounded", () => {
    const week = resolveView("week", 1, ANCHOR);
    const rows: string[] = [];
    for (const n of SCALES) {
      const p = projectEvents(seedEvents({ count: n, anchor: ANCHOR }), week);
      rows.push(
        `  ${n} events → ${p.timed.length} blocks + ${p.allDay.length} lane chips`,
      );
    }
    console.log("week view:\n" + rows.join("\n"));
    // the shape of the problem: it scales with the store
    const big = projectEvents(
      seedEvents({ count: 50_000, anchor: ANCHOR }),
      week,
    );
    expect(big.timed.length).toBeGreaterThan(500);
  });

  it("agenda rows scale with the visible day window", () => {
    const agenda = resolveView("agenda", 1, ANCHOR);
    const rows: string[] = [];
    for (const n of SCALES) {
      const placed = projectEvents(
        seedEvents({ count: n, anchor: ANCHOR }),
        agenda,
      ).all;
      const a = groupAgenda(placed, agenda);
      const entries = a.days.reduce((s, d) => s + d.entries.length, 0);
      rows.push(`  ${n} events → ${a.days.length} days, ${entries} rows`);
    }
    console.log("agenda view:\n" + rows.join("\n"));
  });
});
