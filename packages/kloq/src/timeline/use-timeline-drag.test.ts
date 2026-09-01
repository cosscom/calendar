import { describe, expect, it } from "vitest";
import { clampSpan, createDraft, laneIndexAt, rowOffsets } from "./use-timeline-drag";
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

describe("laneIndexAt", () => {
  const rows = rowOffsets(
    [
      { id: "a", label: "A", height: 40 },
      { id: "b", label: "B", height: 30 },
      { id: "c", label: "C", height: 60 },
    ],
    30,
  );

  it("resolves the first row at its top edge", () => {
    expect(laneIndexAt(0, rows)).toBe(0);
  });

  it("resolves the boundary between two rows to the lower row", () => {
    expect(laneIndexAt(39.9, rows)).toBe(0);
    expect(laneIndexAt(40, rows)).toBe(1);
  });

  it("resolves the boundary into the last row", () => {
    expect(laneIndexAt(69.9, rows)).toBe(1);
    expect(laneIndexAt(70, rows)).toBe(2);
  });

  it("clamps a y above the first row to the first row", () => {
    expect(laneIndexAt(-20, rows)).toBe(0);
  });

  it("clamps a y below the last row to the last row", () => {
    expect(laneIndexAt(10_000, rows)).toBe(2);
  });

  it("returns 0 (an index into nothing) when there are no rows", () => {
    expect(laneIndexAt(50, [])).toBe(0);
  });
});
