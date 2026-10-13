import { describe, expect, it } from "vitest";
import {
  axisLabels,
  createHorizontalAxis,
  majorRules,
  resolveWindow,
  ticksOf,
  zoomWindow,
} from "./timeline-window";
import { ZOOM_DEFAULT } from "./density";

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

describe("resolveWindow — anchor binding (derived vs. controlled)", () => {
  it("derives the window off the anchor when start/end are omitted, so stepping the anchor moves it", () => {
    const day1 = resolveWindow({}, new Date(2026, 8, 1, 12, 0));
    const day2 = resolveWindow({}, new Date(2026, 8, 2, 12, 0));
    expect(day2.start.getTime() - day1.start.getTime()).toBe(24 * 60 * 60_000);
    expect(day2.end.getTime() - day1.end.getTime()).toBe(24 * 60 * 60_000);
    // default derived shape: 8:00 AM - 6:00 PM, a 10-hour span
    expect(day1.start.getHours()).toBe(8);
    expect(day1.end.getHours()).toBe(18);
  });

  it("honours an explicit start/end exactly, ignoring the anchor entirely — the controlled mode", () => {
    const start = new Date(2026, 8, 1, 8, 0);
    const end = new Date(2026, 8, 1, 18, 0);
    const anchor1 = resolveWindow({ start, end }, new Date(2026, 8, 1));
    const anchor2 = resolveWindow({ start, end }, new Date(2026, 11, 25));
    expect(anchor1.start.getTime()).toBe(start.getTime());
    expect(anchor1.end.getTime()).toBe(end.getTime());
    expect(anchor2.start.getTime()).toBe(start.getTime());
    expect(anchor2.end.getTime()).toBe(end.getTime());
  });

  it("honours startOffsetMinutes/spanMinutes overrides in derived mode", () => {
    const w = resolveWindow(
      { startOffsetMinutes: 6 * 60, spanMinutes: 4 * 60 },
      new Date(2026, 8, 1, 12, 0),
    );
    expect(w.start.getHours()).toBe(6);
    expect(w.end.getHours()).toBe(10);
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

describe("zoomWindow", () => {
  it("leaves the default rung untouched", () => {
    const w = dayWindow();
    expect(zoomWindow(w, ZOOM_DEFAULT).pxPerSlot).toBe(w.pxPerSlot);
  });

  it("scales only the px, never the time span", () => {
    const w = dayWindow();
    const zoomed = zoomWindow(w, ZOOM_DEFAULT + 2);
    expect(zoomed.pxPerSlot).toBeGreaterThan(w.pxPerSlot);
    expect(zoomed.slotMinutes).toBe(w.slotMinutes);
    expect(zoomed.start).toEqual(w.start);
    expect(zoomed.end).toEqual(w.end);
  });

  it("coerces a junk rung to the default rather than throwing", () => {
    expect(zoomWindow(dayWindow(), NaN).pxPerSlot).toBe(dayWindow().pxPerSlot);
  });
});

describe("axisLabels", () => {
  it("labels a working day hourly and adds no day tier", () => {
    const labels = axisLabels(dayWindow());
    expect(labels.days).toEqual([]);
    expect(labels.dated).toBe(false);
    expect(labels.ticks.map((t) => t.minuteOfDay)).toEqual([
      480, 540, 600, 660, 720, 780, 840, 900, 960, 1020,
    ]);
  });

  it("gives a week of hour slots one span per day and ticks wide enough to read", () => {
    const week = resolveWindow({
      start: new Date(2026, 8, 7),
      end: new Date(2026, 8, 14),
      slotMinutes: 60,
      pxPerSlot: 32,
    });
    const labels = axisLabels(week);
    expect(labels.days).toHaveLength(7);
    expect(labels.days[0]).toMatchObject({ startMin: 0, endMin: 1440 });
    expect(labels.days[6]).toMatchObject({ startMin: 6 * 1440, endMin: 7 * 1440 });
    // 32px an hour is too tight for hourly labels: every second hour
    expect(labels.ticks.slice(0, 3).map((t) => t.minuteOfDay)).toEqual([0, 120, 240]);
    expect(labels.ticks).toHaveLength(7 * 12);
  });

  it("starts a mid-day window's first day span at the window, not at midnight", () => {
    const twoDays = resolveWindow({
      start: new Date(2026, 8, 1, 18, 0),
      end: new Date(2026, 8, 2, 6, 0),
      slotMinutes: 60,
      pxPerSlot: 60,
    });
    const { days } = axisLabels(twoDays);
    expect(days.map((d) => [d.startMin, d.endMin])).toEqual([
      [0, 360],
      [360, 720],
    ]);
  });

  it("names dates when the slot is a day", () => {
    const labels = axisLabels(rosterWindow());
    expect(labels.dated).toBe(true);
    expect(labels.ticks).toHaveLength(14);
  });
});

describe("majorRules", () => {
  it("marks the hours on a half-hour window and midnights on an hourly one", () => {
    expect(majorRules(dayWindow())).toEqual([0, 60, 120, 180, 240, 300, 360, 420, 480, 540]);
    const week = resolveWindow({
      start: new Date(2026, 8, 7),
      end: new Date(2026, 8, 9),
      slotMinutes: 60,
      pxPerSlot: 32,
    });
    expect(majorRules(week)).toEqual([0, 1440]);
  });
});
