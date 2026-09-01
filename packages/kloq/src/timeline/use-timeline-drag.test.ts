// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  clampSpan,
  createDraft,
  laneFromY,
  meetsMinDuration,
  moveTarget,
  resizeTarget,
  rowOffsets,
  slotForGesture,
  useTimelineDrag,
  type TimelineDragOpts,
} from "./use-timeline-drag";
import { asPlacementId, type CalEvent, type PlacedEvent } from "../lib/calendar-types";
import { resolveWindow } from "../lib/timeline-window";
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

describe("resizeTarget", () => {
  const opts = { snap: 15, minDuration: 15 } as const;

  it("moves the end edge, holding the start", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 60, pointerMin: 150, ...opts }),
    ).toEqual({ startMin: 60, endMin: 150 });
  });

  it("moves the start edge, holding the end", () => {
    expect(
      resizeTarget({ edge: "start", fixedMin: 150, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 60, endMin: 150 });
  });

  it("refuses to collapse past the minimum duration", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 60, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 60, endMin: 75 });
    expect(
      resizeTarget({ edge: "start", fixedMin: 60, pointerMin: 60, ...opts }),
    ).toEqual({ startMin: 45, endMin: 60 });
  });

  it("refuses to invert through the fixed edge", () => {
    expect(
      resizeTarget({ edge: "end", fixedMin: 120, pointerMin: 0, ...opts }),
    ).toEqual({ startMin: 120, endMin: 135 });
  });
});

describe("slotForGesture", () => {
  const w = resolveWindow({
    start: new Date(2026, 8, 1, 8, 0),
    end: new Date(2026, 8, 1, 18, 0),
    slotMinutes: 30,
    pxPerSlot: 40,
  });

  it("converts window minutes into the Date pair constraints expect", () => {
    const slot = slotForGesture(w, 60, 120);
    expect(slot.start).toEqual(new Date(2026, 8, 1, 9, 0));
    expect(slot.end).toEqual(new Date(2026, 8, 1, 10, 0));
    expect(slot.allDay).toBe(false);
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

/**
 * A real jsdom harness, not a pure-function test: the optimistic-commit
 * revert is BEHAVIOUR (an async rejection unwinding a DOM write), not
 * arithmetic, and this is exactly the class of bug pure `moveTarget`/
 * `laneFromY` tests cannot see — they never touch the node the drag actually
 * writes to.
 *
 * Deliberately placed on lane 1 (not lane 0) at a 20px sub-row offset (not
 * sub-row 0): lane 0 / sub-row 0 is the one case where a canvas-frame vs.
 * node-frame mix-up is invisible, because both frames agree there.
 */
describe("move — optimistic commit revert (jsdom harness)", () => {
  afterEach(() => {
    cleanup();
  });

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  function setup() {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);

    // three 50px lanes stacked from y=0
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    // as React would have rendered it: left is track-relative (lines up with
    // the canvas frame by coincidence, since both start at x=0), top is
    // relative to the bar's OWN lane's TimelineRow — a 20px sub-row offset,
    // nothing to do with the canvas-cumulative lane tops [0, 50, 100]
    barEl.getBoundingClientRect = () => rect({ top: 70, bottom: 98, left: 80, right: 160, height: 28, width: 80 });
    barEl.style.left = "80px";
    barEl.style.top = "20px";

    const lanes: Lane[] = [
      { id: "room-a", label: "A" },
      { id: "room-b", label: "B" },
      { id: "room-c", label: "C" },
    ];

    const timelineWindow = resolveWindow({
      start: new Date(2026, 0, 1, 0, 0),
      end: new Date(2026, 0, 1, 10, 0),
      slotMinutes: 30,
      pxPerSlot: 40,
    });

    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T01:00:00Z",
      end: "2026-01-01T02:00:00Z",
    } as CalEvent;

    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 1,
      endLaneIndex: 1,
      dayIndex: 1,
      endDayIndex: 1,
      startMin: 60,
      endMin: 120,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitMove = vi.fn().mockReturnValue(Promise.reject(new Error("refused")));

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: timelineWindow,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      commitCreate: () => "unused",
      commitMove,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    return { barEl, event, opts, commitMove };
  }

  it("snaps a lane-1, sub-row-20px bar back to its exact origin when commitMove rejects", async () => {
    const { barEl, event, opts, commitMove } = setup();
    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 100,
      clientY: 84,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: barEl,
      target: barEl,
      stopPropagation: () => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    act(() => {
      result.current.onEventPointerDown(downEvent, event);
    });

    // past the threshold, into a different lane (lane 0's band) and a later time
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 220, clientY: 20 }),
      );
    });

    // in flight: a translate delta carries the move; the node's own left/top
    // (its lane-relative sub-row offset) are never touched
    expect(barEl.style.transform).not.toBe("");
    expect(barEl.style.left).toBe("80px");
    expect(barEl.style.top).toBe("20px");

    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitMove).toHaveBeenCalledWith("e1", { laneId: "room-a", startMin: 150, endMin: 210 });

    // landCommit's rejection handler lands on a microtask
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(barEl.style.transform).toBe("");
    expect(barEl.style.left).toBe("80px");
    expect(barEl.style.top).toBe("20px");
  });
});

/**
 * Same shape as the move harness above, for the resize gesture: a rejected
 * `commitResize` must snap the bar's width (and, for a start-edge grab, its
 * translate) back to exactly where it started.
 *
 * Deliberately on lane 2 (not lane 0) with a 15px sub-row offset (not 0 or
 * the move test's 20px) — the same rationale as the move harness: lane 0 /
 * sub-row 0 is the one case where a canvas-frame vs. node-frame mix-up is
 * invisible.
 */
describe("resize — optimistic commit revert (jsdom harness)", () => {
  afterEach(() => {
    cleanup();
  });

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  function setup() {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    const edgeEl = document.createElement("span");
    edgeEl.setAttribute("data-resize-edge", "end");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    barEl.append(edgeEl);

    // three 50px lanes stacked from y=0; the bar lives in lane 2 (top 100)
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    // as React would have rendered it: left is track-relative, top is a
    // 15px sub-row offset inside lane 2's own TimelineRow — nothing to do
    // with the canvas-cumulative lane tops [0, 50, 100]
    barEl.getBoundingClientRect = () => rect({ top: 115, bottom: 143, left: 80, right: 160, height: 28, width: 80 });
    barEl.style.left = "80px";
    barEl.style.top = "15px";
    barEl.style.width = "80px";

    const lanes: Lane[] = [
      { id: "room-a", label: "A" },
      { id: "room-b", label: "B" },
      { id: "room-c", label: "C" },
    ];

    const timelineWindow = resolveWindow({
      start: new Date(2026, 0, 1, 0, 0),
      end: new Date(2026, 0, 1, 10, 0),
      slotMinutes: 30,
      pxPerSlot: 40,
    });

    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T01:00:00Z",
      end: "2026-01-01T02:00:00Z",
    } as CalEvent;

    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 2,
      endLaneIndex: 2,
      dayIndex: 2,
      endDayIndex: 2,
      startMin: 60,
      endMin: 120,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitResize = vi.fn().mockReturnValue(Promise.reject(new Error("refused")));

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: timelineWindow,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      commitCreate: () => "unused",
      commitMove: () => undefined,
      commitResize,
      openEditor: () => {},
    };

    return { barEl, edgeEl, event, opts, commitResize };
  }

  it("snaps a lane-2, sub-row-15px bar back to its exact original width when commitResize rejects", async () => {
    const { barEl, edgeEl, event, opts, commitResize } = setup();
    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 160,
      clientY: 115,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: barEl,
      target: edgeEl,
      stopPropagation: () => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    act(() => {
      result.current.onEventPointerDown(downEvent, event);
    });

    // past the threshold, dragging the end edge out to minute 180
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 240, clientY: 115 }),
      );
    });

    // in flight: width grows via a direct style write, but the node's own
    // left/top (its lane-relative sub-row offset) are never touched
    expect(barEl.style.width).toBe("160px");
    expect(barEl.style.left).toBe("80px");
    expect(barEl.style.top).toBe("15px");

    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitResize).toHaveBeenCalledWith("e1", { startMin: 60, endMin: 180 });

    // landCommit's rejection handler lands on a microtask
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(barEl.style.transform).toBe("");
    expect(barEl.style.width).toBe("80px");
    expect(barEl.style.left).toBe("80px");
    expect(barEl.style.top).toBe("15px");
  });
});
