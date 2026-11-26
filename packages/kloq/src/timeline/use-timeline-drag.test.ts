// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUTTER_WIDTH } from "./timeline-grid";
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
import { createConstraints } from "../lib/constraints";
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
      formatBarTime: (s, e) => `${s}-${e}`,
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
 * Task 15 review, finding I1: zoom's `⌘.`/`⌘,` shortcuts are plain `keydown`
 * listeners, so pointer capture never blocks them — a zoom change is
 * reachable mid-gesture. `axis()` was never stale (it always reads
 * `optsRef.current.window` live), but `MoveDrag`/`ResizeDrag` used to cache
 * their horizontal origin as a PX value at pointerdown; a later frame then
 * rebuilt the axis fresh but subtracted that stale px origin, so origin and
 * target disagreed the instant the scale changed. This drives a real move,
 * changes `opts.window`'s `pxPerSlot` between the engaging move and a later
 * one (exactly what `TimelineApp` re-passing a freshly `zoomWindow`-ed
 * window does), and asserts the rendered transform reflects the NEW scale
 * throughout — not the scale captured at pointerdown.
 */
describe("move — mid-gesture zoom (jsdom harness)", () => {
  afterEach(() => {
    cleanup();
  });

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  /** slotMinutes 60, pxPerSlot 60 -> a clean 1px/minute at the starting zoom rung. */
  function makeWindow(pxPerSlot: number) {
    return resolveWindow({
      start: new Date(2026, 0, 1, 0, 0),
      end: new Date(2026, 0, 1, 10, 0),
      slotMinutes: 60,
      pxPerSlot,
    });
  }

  function setup() {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);

    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 60, right: 120, height: 28, width: 60 });
    barEl.style.left = "60px";
    barEl.style.top = "0px";

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];

    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T01:00:00Z",
      end: "2026-01-01T02:00:00Z",
    } as CalEvent;

    // 1:00 PM window-local start, 60min duration, at the 1px/min starting zoom
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 60,
      endMin: 120,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitMove = vi.fn().mockReturnValue(undefined);

    function makeOpts(window: ReturnType<typeof makeWindow>): TimelineDragOpts {
      return {
        canvasRef: { current: canvasEl },
        trackRef: { current: trackEl },
        draftRef: { current: draftEl },
        window,
        lanes,
        rowHeight: 50,
        snapMinutes: 1,
        minDurationMinutes: 15,
        formatBarTime: (s, e) => `${s}-${e}`,
        commitCreate: () => "unused",
        commitMove,
        commitResize: () => undefined,
        openEditor: () => {},
      };
    }

    return { barEl, event, makeOpts, commitMove };
  }

  it("re-derives the horizontal origin from the live axis after a mid-gesture zoom, not the pointerdown scale", () => {
    const { barEl, event, makeOpts } = setup();
    const { result, rerender } = renderHook(
      (opts: TimelineDragOpts) => useTimelineDrag(opts),
      { initialProps: makeOpts(makeWindow(60)) },
    );

    const downEvent = {
      button: 0,
      ctrlKey: false,
      // grabs exactly at the bar's own start (toPx(60) === 60 at 1px/min) —
      // this is the moment a px-valued origin would have been captured by
      // the pre-fix code
      clientX: 60,
      clientY: 14,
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

    // TimelineApp re-passing `zoomWindow(window, newZoom)` — same
    // start/end/slotMinutes, doubled pxPerSlot (2px/min) — BEFORE the drag
    // has engaged at all. Zoom's `⌘.`/`⌘,` shortcuts are `keydown`
    // listeners; pointer capture never blocks them, so this ordering
    // (pointerdown, then a zoom keystroke, then the first move past the
    // drag threshold) is exactly what a real gesture can produce.
    act(() => {
      rerender(makeOpts(makeWindow(120)));
    });

    // the FIRST move past the threshold — this is what engages the drag and
    // computes the origin. clientX 210 -> pxToMinutes(210) at the NEW
    // (2px/min) scale = 105 -> target startMin 105 (grabOffsetMin is 0).
    // Correct origin at the new scale is toPx(60) = 120, so the correct
    // delta is toPx(105) - 120 = 90. The pre-fix bug captured the origin in
    // PX at pointerdown — under the OLD (1px/min) scale that was toPx(60) =
    // 60 — so it would render translate(150px, ...) instead: a fixed px
    // value read against a freshly-rebuilt axis it no longer agrees with.
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 210, clientY: 14 }),
      );
    });

    expect(barEl.style.transform).toBe("translate(90px, 0px)");
  });
});

/**
 * CRITICAL regression guard: gap #2 (bringing the calendar's title+time
 * treatment to the timeline) turned `[data-slot="event-time"]` from
 * `sr-only` into VISIBLE text — and `use-timeline-drag.ts` had no code
 * writing to it during a drag (`renderMove`/`renderResize` only wrote
 * `transform`/`width`). The label FROZE at its pre-drag value for the whole
 * gesture, then jumped to the truth on commit. This drives a real move and
 * asserts the label actually tracks the pointer, mirroring
 * `../calendar/use-drag-engine.ts`'s `timeEl` writes
 * (`renderMove`/`renderResize` there).
 */
describe("move — live time label (jsdom harness)", () => {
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
    const timeEl = document.createElement("span");
    timeEl.setAttribute("data-slot", "event-time");
    barEl.append(timeEl);
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);

    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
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

    // a deterministic stub, distinct from the real calendar-matching
    // formatter — this test cares only that the label tracks whatever
    // `formatBarTime` is asked to render, not what the real conversion does
    // (that's `timeline-block.test.tsx`'s job)
    const formatBarTime = (s: number, e: number) => `${s}-${e}`;
    const commitMove = vi.fn().mockReturnValue(undefined);

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: timelineWindow,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime,
      commitCreate: () => "unused",
      commitMove,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    return { barEl, timeEl, event, opts, commitMove, formatBarTime };
  }

  it("updates the visible time label mid-drag, then agrees with the committed span at drop", () => {
    const { barEl, timeEl, event, opts, commitMove, formatBarTime } = setup();
    const { result } = renderHook(() => useTimelineDrag(opts));

    // pre-drag: the static render (`TimelineBlock`, exercised separately in
    // `timeline-block.test.tsx`) is what populates this in the real app —
    // this bare-DOM harness starts it empty on purpose, so the assertion
    // below can only pass if the DRAG ITSELF wrote the label.
    expect(timeEl.textContent).toBe("");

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

    // past the threshold, into a different lane and a later time — same
    // gesture as the optimistic-commit-revert harness above
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 220, clientY: 20 }),
      );
    });

    // THE point of this test: mid-drag, the label must have moved off its
    // pre-drag value and match the in-flight target span the engine computed
    // (asserted independently below via `commitMove`'s argument).
    expect(timeEl.textContent).not.toBe(formatBarTime(event.startMin, event.endMin));
    expect(timeEl.textContent).toBe(formatBarTime(150, 210));

    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitMove).toHaveBeenCalledWith("e1", { laneId: "room-a", startMin: 150, endMin: 210 });
    // the label at drop agrees with what was actually committed
    expect(timeEl.textContent).toBe(formatBarTime(150, 210));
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

  // the real resource gutter's width: trackEl sits this many px to the right
  // of canvasEl in client space, so a horizontal frame mix-up (reading
  // pointer x against the wrong rect) is visible rather than accidentally
  // cancelling out at left:0/left:0.

  function setup() {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    const startEdgeEl = document.createElement("span");
    const endEdgeEl = document.createElement("span");
    startEdgeEl.setAttribute("data-resize-edge", "start");
    endEdgeEl.setAttribute("data-resize-edge", "end");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    barEl.append(startEdgeEl, endEdgeEl);

    // three 50px lanes stacked from y=0; the bar lives in lane 2 (top 100).
    // canvasEl's left edge sits GUTTER_WIDTH px to the left of trackEl's, per
    // `TimelineDragOpts.trackRef`'s doc — every horizontal read in the engine
    // must go through trackRect(), never canvasRect().
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () =>
      rect({ top: 0, bottom: 150, left: GUTTER_WIDTH, right: GUTTER_WIDTH + 800 });
    // as React would have rendered it: left is track-relative, top is a
    // 15px sub-row offset inside lane 2's own TimelineRow — nothing to do
    // with the canvas-cumulative lane tops [0, 50, 100]
    barEl.getBoundingClientRect = () =>
      rect({ top: 115, bottom: 143, left: GUTTER_WIDTH + 80, right: GUTTER_WIDTH + 160, height: 28, width: 80 });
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
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove: () => undefined,
      commitResize,
      openEditor: () => {},
    };

    return { barEl, startEdgeEl, endEdgeEl, event, opts, commitResize };
  }

  it("snaps a lane-2, sub-row-15px bar back to its exact original width when an end-edge commitResize rejects", async () => {
    const { barEl, endEdgeEl, event, opts, commitResize } = setup();
    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      // the bar's right edge, track-relative 160, in client space through the gutter
      clientX: GUTTER_WIDTH + 160,
      clientY: 115,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: barEl,
      target: endEdgeEl,
      stopPropagation: () => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    act(() => {
      result.current.onEventPointerDown(downEvent, event);
    });

    // past the threshold, dragging the end edge out to minute 180
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: GUTTER_WIDTH + 240, clientY: 115 }),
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

  /**
   * A start-edge grab, off-centre in the 8px handle by 8px (grabbed at
   * track-relative 88, the handle's outer edge, not the bar's true edge at
   * 80): exercises `vDx` (non-zero — a start-edge resize IS a translate,
   * unlike the end-edge case above) and `grabOffsetMin` (the grab is 6
   * minutes into the handle; without subtracting it, the computed span would
   * snap to a different 15-minute step — 30/120 instead of the correct
   * 15/120 — so a regression here fails on the exact span, not just the sign
   * of vDx).
   */
  it("snaps a lane-2, sub-row-15px bar back to its exact original position when a start-edge commitResize rejects", async () => {
    const { barEl, startEdgeEl, event, opts, commitResize } = setup();
    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      // 8px into the start handle (track-relative 88), not the bar's true edge (80)
      clientX: GUTTER_WIDTH + 88,
      clientY: 115,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: barEl,
      target: startEdgeEl,
      stopPropagation: () => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    act(() => {
      result.current.onEventPointerDown(downEvent, event);
    });

    // past the threshold, dragging the start edge in to track-relative 32
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: GUTTER_WIDTH + 32, clientY: 115 }),
      );
    });

    // in flight: a non-zero translate carries the shifted start edge, width
    // grows to cover the extended span, left/top are never touched
    expect(barEl.style.transform).toBe("translate(-60px, 0)");
    expect(barEl.style.width).toBe("140px");
    expect(barEl.style.left).toBe("80px");
    expect(barEl.style.top).toBe("15px");

    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    // 15, not 30 — proves the 6-minute grab offset was subtracted, not ignored
    expect(commitResize).toHaveBeenCalledWith("e1", { startMin: 15, endMin: 120 });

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


/**
 * The constraint-refusal wiring: `slotForGesture` + `allows()` gating all
 * three gestures' commits. Each test is a full pointer sequence through the
 * real hook, not a call into `allows()` directly, so a wiring mistake (wrong
 * gesture literal, a dropped `origin`, `slotAllowed` creeping back in) shows
 * up the same way a host would see it — a silent revert, not a thrown error.
 */
describe("constraint refusal (jsdom harness)", () => {
  afterEach(() => {
    cleanup();
  });

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  it("refuses a create landing entirely before minDate", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];
    const commitCreate = vi.fn().mockReturnValue("new-id");
    // window starts 2026-01-01T00:00; minDate 02:00 refuses anything before minute 120
    const constraints = createConstraints({ minDate: new Date(2026, 0, 1, 2, 0) });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 10, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate,
      commitMove: () => undefined,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 0,
      clientY: 10,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: canvasEl,
      target: canvasEl,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    act(() => {
      result.current.onCanvasPointerDown(downEvent);
    });
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 60, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitCreate).not.toHaveBeenCalled();
  });

  it("refuses a move landing entirely before minDate", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 240, right: 320, height: 28, width: 80 });
    barEl.style.left = "240px";
    barEl.style.top = "0px";

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];
    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T03:00:00Z",
      end: "2026-01-01T04:00:00Z",
    } as CalEvent;
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 180,
      endMin: 240,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitMove = vi.fn();
    // minDate 02:00 (minute 120); target 00:00-01:00 is entirely earlier and
    // disjoint from the origin (03:00-04:00), so there is no exemption
    const constraints = createConstraints({ minDate: new Date(2026, 0, 1, 2, 0) });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 10, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 240,
      clientY: 10,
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
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 0, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitMove).not.toHaveBeenCalled();
    expect(barEl.style.transform).toBe("");
  });

  it("refuses a resize extending past maxDate", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    const edgeEl = document.createElement("span");
    edgeEl.setAttribute("data-resize-edge", "end");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    barEl.append(edgeEl);
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 240, right: 320, height: 28, width: 80 });
    barEl.style.left = "240px";
    barEl.style.top = "0px";
    barEl.style.width = "80px";

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];
    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T03:00:00Z",
      end: "2026-01-01T04:00:00Z",
    } as CalEvent;
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 180,
      endMin: 240,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitResize = vi.fn();
    // maxDate 05:00 (minute 300); dragging the end to minute 330 newly
    // occupies [240, 330), which crosses it
    const constraints = createConstraints({ maxDate: new Date(2026, 0, 1, 5, 0) });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 10, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove: () => undefined,
      commitResize,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 320,
      clientY: 10,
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
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 440, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitResize).not.toHaveBeenCalled();
    expect(barEl.style.transform).toBe("");
    expect(barEl.style.width).toBe("80px");
  });

  /**
   * The Critical case: an event that already overlaps refused time (08:00
   * starts before the 09:00 `minDate`) must still be resizable when the
   * change only touches ALLOWED time — the calendar's `newlyOccupied`
   * exemption, which a bare `slotAllowed(c, wholeTarget)` call cannot see
   * because it has no origin to exempt against.
   */
  it("allows a resize that only newly occupies time on the allowed side of minDate", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    const edgeEl = document.createElement("span");
    edgeEl.setAttribute("data-resize-edge", "end");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    barEl.append(edgeEl);
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 50, left: 0, right: 800 });
    // event spans 08:00-10:00 (minute 480-600); origin already starts before
    // the 09:00 minDate below
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 640, right: 800, height: 28, width: 160 });
    barEl.style.left = "640px";
    barEl.style.top = "0px";
    barEl.style.width = "160px";

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];
    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T08:00:00Z",
      end: "2026-01-01T10:00:00Z",
    } as CalEvent;
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 480,
      endMin: 600,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitResize = vi.fn();
    // minDate 09:00 (minute 540) — the ORIGIN (480-600) already straddles it;
    // dragging the end to 11:00 newly occupies only [600, 660), entirely past it
    const constraints = createConstraints({ minDate: new Date(2026, 0, 1, 9, 0) });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 12, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove: () => undefined,
      commitResize,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 800,
      clientY: 10,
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
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 880, clientY: 10 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitResize).toHaveBeenCalledWith("e1", { startMin: 480, endMin: 660 });
  });

  it("refuses a lane-move when the host's canDrop vetoes the event", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    // two 50px lanes; the bar starts in lane 0
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 100, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 100, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 240, right: 320, height: 28, width: 80 });
    barEl.style.left = "240px";
    barEl.style.top = "0px";

    const lanes: Lane[] = [
      { id: "room-a", label: "A" },
      { id: "room-b", label: "B" },
    ];
    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T03:00:00Z",
      end: "2026-01-01T04:00:00Z",
    } as CalEvent;
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 180,
      endMin: 240,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitMove = vi.fn();
    // no time bounds at all — only the host veto can refuse this move
    const constraints = createConstraints({ canDrop: () => false });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 10, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 240,
      clientY: 10,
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
    // straight down into lane 1's band, no time change
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 240, clientY: 60 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitMove).not.toHaveBeenCalled();
    expect(barEl.style.transform).toBe("");
  });

  it("tells the host's canDrop which row the bar would land on", () => {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);
    // two 50px lanes; the bar starts in lane 0
    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 100, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 100, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 240, right: 320, height: 28, width: 80 });
    barEl.style.left = "240px";
    barEl.style.top = "0px";

    const lanes: Lane[] = [
      { id: "room-a", label: "A" },
      { id: "room-b", label: "B" },
    ];
    const source = {
      id: "e1",
      title: "Standup",
      color: "blue",
      start: "2026-01-01T03:00:00Z",
      end: "2026-01-01T04:00:00Z",
    } as CalEvent;
    const event: PlacedEvent = {
      id: asPlacementId("e1"),
      title: "Standup",
      color: "blue",
      allDay: false,
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 180,
      endMin: 240,
      segment: { i: 0, n: 1 },
      source,
    };

    const commitMove = vi.fn();
    // a rule about the row, not the time: room B takes no bookings
    const seen: (string | undefined)[] = [];
    const constraints = createConstraints({
      canDrop: (_event, target) => {
        seen.push(target.laneId);
        return target.laneId !== "room-b";
      },
    });

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: resolveWindow({
        start: new Date(2026, 0, 1, 0, 0),
        end: new Date(2026, 0, 1, 10, 0),
        slotMinutes: 30,
        pxPerSlot: 40,
      }),
      constraints,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove,
      commitResize: () => undefined,
      openEditor: () => {},
    };

    const { result } = renderHook(() => useTimelineDrag(opts));

    const downEvent = {
      button: 0,
      ctrlKey: false,
      clientX: 240,
      clientY: 10,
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
    // straight down into lane 1's band, no time change
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 240, clientY: 60 }),
      );
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(commitMove).not.toHaveBeenCalled();
    expect(barEl.style.transform).toBe("");
    // asked about the row under the pointer, never left to guess from the event's own row
    expect(seen.at(-1)).toBe("room-b");
  });
});

/**
 * Finding 3 from the round-1 review: `finish()` calls `openEditor` on a
 * `wasClick` (unmoved) release, reusing the same hook the calendar engine
 * uses for both a click on a fresh create and a click on an existing bar.
 * Escape must never travel that path — it is a cancel, not a click.
 */
describe("click / Escape on an existing bar", () => {
  afterEach(() => {
    cleanup();
  });

  function rect(partial: Partial<DOMRect>): DOMRect {
    return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}), ...partial };
  }

  function setup(openEditor: (id: string) => void) {
    const canvasEl = document.createElement("div");
    const trackEl = document.createElement("div");
    const draftEl = document.createElement("div");
    const barEl = document.createElement("div");
    document.body.append(canvasEl, trackEl, draftEl);
    canvasEl.append(barEl);

    canvasEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    trackEl.getBoundingClientRect = () => rect({ top: 0, bottom: 150, left: 0, right: 800 });
    barEl.getBoundingClientRect = () => rect({ top: 0, bottom: 28, left: 80, right: 160, height: 28, width: 80 });
    barEl.style.left = "80px";
    barEl.style.top = "0px";

    const lanes: Lane[] = [{ id: "room-a", label: "A" }];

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
      laneIndex: 0,
      endLaneIndex: 0,
      dayIndex: 0,
      endDayIndex: 0,
      startMin: 60,
      endMin: 120,
      segment: { i: 0, n: 1 },
      source,
    };

    const opts: TimelineDragOpts = {
      canvasRef: { current: canvasEl },
      trackRef: { current: trackEl },
      draftRef: { current: draftEl },
      window: timelineWindow,
      lanes,
      rowHeight: 50,
      snapMinutes: 15,
      minDurationMinutes: 15,
      formatBarTime: (s, e) => `${s}-${e}`,
      commitCreate: () => "unused",
      commitMove: () => undefined,
      commitResize: () => undefined,
      openEditor,
    };

    return { barEl, event, opts };
  }

  const downEvent = (barEl: HTMLElement) =>
    ({
      button: 0,
      ctrlKey: false,
      clientX: 100,
      clientY: 10,
      pointerId: 1,
      pointerType: "mouse",
      currentTarget: barEl,
      target: barEl,
      stopPropagation: () => {},
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any;

  it("a plain pointerdown/up on a bar (no movement) fires openEditor", () => {
    const openEditor = vi.fn();
    const { barEl, event, opts } = setup(openEditor);
    const { result } = renderHook(() => useTimelineDrag(opts));

    act(() => {
      result.current.onEventPointerDown(downEvent(barEl), event);
    });
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(openEditor).toHaveBeenCalledWith("e1");
  });

  it("Escape on an unmoved press does NOT fire openEditor", () => {
    const openEditor = vi.fn();
    const { barEl, event, opts } = setup(openEditor);
    const { result } = renderHook(() => useTimelineDrag(opts));

    act(() => {
      result.current.onEventPointerDown(downEvent(barEl), event);
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    // release the (now-abandoned) gesture, so a lingering pointerup can't
    // sneak the click path in after the fact either
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
    });

    expect(openEditor).not.toHaveBeenCalled();
  });
});
