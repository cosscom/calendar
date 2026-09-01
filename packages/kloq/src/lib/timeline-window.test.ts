import { describe, expect, it } from "vitest";
import { createHorizontalAxis, resolveWindow, ticksOf } from "./timeline-window";

/** One working day, half-hour slots, 40px each — the room-booking shape. */
const dayWindow = () =>
  resolveWindow({
    start: new Date(2026, 8, 1, 8, 0),
    end: new Date(2026, 8, 1, 18, 0),
    slotMinutes: 30,
    pxPerSlot: 40,
  });

/** A fortnight of day slots — the roster shape. */
const rosterWindow = () =>
  resolveWindow({
    start: new Date(2026, 8, 1),
    end: new Date(2026, 8, 15),
    slotMinutes: 1440,
    pxPerSlot: 120,
  });

describe("resolveWindow", () => {
  it("rejects a backwards range by giving it one slot of width", () => {
    const w = resolveWindow({
      start: new Date(2026, 8, 2),
      end: new Date(2026, 8, 1),
      slotMinutes: 60,
      pxPerSlot: 40,
    });
    expect(w.end.getTime()).toBeGreaterThan(w.start.getTime());
  });

  it("clamps a nonsense slot size rather than throwing", () => {
    const w = resolveWindow({ slotMinutes: 0, pxPerSlot: -5 });
    expect(w.slotMinutes).toBeGreaterThan(0);
    expect(w.pxPerSlot).toBeGreaterThan(0);
  });
});

describe("createHorizontalAxis", () => {
  it("is oriented along x and starts at zero", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.orientation).toBe("x");
    expect(axis.startMin).toBe(0);
    expect(axis.toPx(0)).toBe(0);
  });

  it("measures minutes from the window start, not from midnight", () => {
    const axis = createHorizontalAxis(dayWindow());
    // 09:00 is 60 minutes into a window that opens at 08:00, and 30 min is 40px
    expect(axis.toPx(60)).toBe(80);
  });

  it("spans the whole window in extentPx", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.endMin).toBe(600);
    expect(axis.extentPx).toBe(800);
  });

  it("round-trips px and minutes", () => {
    const axis = createHorizontalAxis(rosterWindow());
    for (const min of [0, 1440, 5000, 20160]) {
      expect(axis.pxToMinutes(axis.toPx(min))).toBeCloseTo(min, 10);
    }
  });

  it("clamps to the window", () => {
    const axis = createHorizontalAxis(dayWindow());
    expect(axis.clamp(-100)).toBe(0);
    expect(axis.clamp(99999)).toBe(600);
  });
});

describe("ticksOf", () => {
  it("emits one tick per slot", () => {
    expect(ticksOf(dayWindow())).toHaveLength(20);
  });

  it("marks the hour boundaries major on a sub-hour window", () => {
    const ticks = ticksOf(dayWindow());
    expect(ticks[0].major).toBe(true);
    expect(ticks[1].major).toBe(false);
    expect(ticks[2].major).toBe(true);
  });

  it("marks day boundaries major on a day-slot window", () => {
    const ticks = ticksOf(rosterWindow());
    expect(ticks).toHaveLength(14);
    expect(ticks.every((t) => t.major)).toBe(true);
  });

  it("labels every tick", () => {
    for (const tick of ticksOf(dayWindow())) expect(tick.label).not.toBe("");
  });
});
