import { describe, expect, it } from "vitest";
import {
  clampSpan,
  createDraft,
  laneFromY,
  meetsMinDuration,
  moveTarget,
  rowOffsets,
} from "./use-timeline-drag";
import type { Lane } from "../lib/lane";

const draft = (anchorMin: number, pointerMin: number) =>
  createDraft({ anchorMin, pointerMin, snap: 15, minDuration: 15 });

describe("createDraft", () => {
  it("grows forward from the anchor", () => {
    expect(draft(60, 120)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("inverts cleanly when dragged backwards", () => {
    expect(draft(120, 60)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("snaps both edges to the step", () => {
    expect(draft(63, 118)).toEqual({ startMin: 60, endMin: 120 });
  });

  it("holds a minimum duration when the pointer has barely moved", () => {
    expect(draft(60, 62)).toEqual({ startMin: 60, endMin: 75 });
  });

  it("holds the minimum duration on an inverted near-zero drag", () => {
    expect(draft(60, 58)).toEqual({ startMin: 45, endMin: 60 });
  });
});

describe("clampSpan", () => {
  it("leaves an in-bounds span untouched", () => {
    expect(clampSpan({ startMin: 60, endMin: 120 }, 0, 600)).toEqual({
      startMin: 60,
      endMin: 120,
    });
  });

  it("clamps an edge below the window's start", () => {
    expect(clampSpan({ startMin: -30, endMin: 15 }, 0, 600)).toEqual({
      startMin: 0,
      endMin: 15,
    });
  });

  it("clamps an edge past the window's end", () => {
    expect(clampSpan({ startMin: 590, endMin: 630 }, 0, 600)).toEqual({
      startMin: 590,
      endMin: 600,
    });
  });

  it("holds the minimum-duration floor from escaping the window (I4)", () => {
    // anchored one snap-step from the end: createDraft's floor pushes 15 min past window.end
    const raw = createDraft({ anchorMin: 597, pointerMin: 597, snap: 15, minDuration: 15 });
    expect(raw).toEqual({ startMin: 600, endMin: 615 });
    expect(clampSpan(raw, 0, 600)).toEqual({ startMin: 600, endMin: 600 });
  });
});

describe("rowOffsets", () => {
  it("stacks declared and default heights cumulatively", () => {
    const lanes: Lane[] = [
      { id: "a", label: "A", height: 40 },
      { id: "b", label: "B" },
      { id: "c", label: "C", height: 60 },
    ];
    expect(rowOffsets(lanes, 30)).toEqual([
      { top: 0, height: 40 },
      { top: 40, height: 30 },
      { top: 70, height: 60 },
    ]);
  });

  it("returns an empty array for no lanes", () => {
    expect(rowOffsets([], 30)).toEqual([]);
  });
});

describe("moveTarget", () => {
  const move = (pointerMin: number) =>
    moveTarget({
      grabOffsetMin: 20,
      pointerMin,
      duration: 60,
      snap: 15,
      windowEndMin: 600,
    });

  it("keeps the grabbed point welded under the pointer", () => {
    expect(move(200)).toEqual({ startMin: 180, endMin: 240 });
  });

  it("snaps the start, preserving the duration exactly", () => {
    const out = move(208);
    expect(out.endMin - out.startMin).toBe(60);
    expect(out.startMin % 15).toBe(0);
  });

  it("refuses to run off the left edge", () => {
    expect(move(0)).toEqual({ startMin: 0, endMin: 60 });
  });

  it("refuses to run off the right edge", () => {
    expect(move(9999)).toEqual({ startMin: 540, endMin: 600 });
  });
});

describe("laneFromY", () => {
  // three 48px rows starting at y=0
  const tops = [0, 48, 96];
  const rect = { top: 0, bottom: 144 } as DOMRect;

  it("finds the row under the pointer", () => {
    expect(laneFromY(10, rect, tops)).toBe(0);
    expect(laneFromY(60, rect, tops)).toBe(1);
    expect(laneFromY(100, rect, tops)).toBe(2);
  });

  it("clamps above the first row and below the last", () => {
    expect(laneFromY(-50, rect, tops)).toBe(0);
    expect(laneFromY(9999, rect, tops)).toBe(2);
  });

  it("agrees with rowOffsets-derived tops on row boundaries", () => {
    const rows = rowOffsets(
      [
        { id: "a", label: "A", height: 40 },
        { id: "b", label: "B", height: 30 },
        { id: "c", label: "C", height: 60 },
      ],
      30,
    );
    const laneTops = rows.map((r) => r.top);
    const bandRect = { top: 0, bottom: 130 } as DOMRect;
    expect(laneFromY(0, bandRect, laneTops)).toBe(0);
    expect(laneFromY(39.9, bandRect, laneTops)).toBe(0);
    expect(laneFromY(40, bandRect, laneTops)).toBe(1);
    expect(laneFromY(69.9, bandRect, laneTops)).toBe(1);
    expect(laneFromY(70, bandRect, laneTops)).toBe(2);
  });
});

describe("meetsMinDuration", () => {
  it("refuses the clamped zero-length edge case (anchor 597, snap 15, window 600)", () => {
    const raw = createDraft({ anchorMin: 597, pointerMin: 597, snap: 15, minDuration: 15 });
    const span = clampSpan(raw, 0, 600);
    expect(span).toEqual({ startMin: 600, endMin: 600 });
    expect(meetsMinDuration(span, 15)).toBe(false);
  });

  it("accepts a span exactly at the floor", () => {
    expect(meetsMinDuration({ startMin: 0, endMin: 15 }, 15)).toBe(true);
  });

  it("refuses a span short of the floor", () => {
    expect(meetsMinDuration({ startMin: 0, endMin: 10 }, 15)).toBe(false);
  });
});
