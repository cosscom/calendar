"use client";

/**
 * use-timeline-drag — the timeline's own pointer state machine, parallel to
 * the calendar's use-drag-engine (`../calendar/use-drag-engine.ts`). Same
 * laws: `pointerdown` + `setPointerCapture`, one state object, one rAF loop,
 * transforms/geometry written straight to DOM nodes so React sees nothing
 * until drop, every frame published to `craft-bus`. It reuses the calendar's
 * primitives (craft-bus, long-press, edge-autoscroll, the timeline axis) but
 * never touches the calendar engine itself.
 *
 * Scope for this task: the create gesture only — drag across an empty row to
 * draft a booking. Move and resize land in later tasks and will extend the
 * `Drag` union this file defines.
 */

import { useEffect, useState } from "react";
import type React from "react";
import { craftBus, type DragFrame } from "../lib/craft-bus";
import { DRAG_THRESHOLD_PX, type PlacedEvent } from "../lib/calendar-types";
import {
  beginLongPress,
  longPressMove,
  longPressTick,
  wantsLongPress,
  LONG_PRESS_MS,
  type LongPressState,
} from "../lib/long-press";
import { autoScrollDelta } from "../lib/edge-autoscroll";
import {
  createHorizontalAxis,
  instantAtMinute,
  type TimelineWindow,
} from "../lib/timeline-window";
import type { Lane } from "../lib/lane";
import { useLatest } from "../lib/use-latest";

// Same edge-scroll feel as the calendar engine (`EDGE_ZONE`/`EDGE_MAX_V` in
// `../lib/drag-engine/constants`), restated here rather than imported: that
// module is calendar-internal wiring, not one of the shared primitives.
const EDGE_ZONE = 48;
const EDGE_MAX_V = 16;

export interface CreateDraftOptions {
  /** where the gesture started, in minutes from the window origin */
  anchorMin: number;
  /** where the pointer is now */
  pointerMin: number;
  /** snap step in minutes */
  snap: number;
  /** the shortest draft a gesture may produce */
  minDuration: number;
}

/**
 * The create gesture's span. Both edges snap; dragging backwards inverts
 * cleanly rather than collapsing; a barely-moved pointer still yields a
 * minimum-length draft on the side the pointer is heading.
 */
export function createDraft({
  anchorMin,
  pointerMin,
  snap,
  minDuration,
}: CreateDraftOptions): { startMin: number; endMin: number } {
  const step = (m: number) => Math.round(m / snap) * snap;
  const a = step(anchorMin);
  const b = step(pointerMin);
  if (b > a) return { startMin: a, endMin: Math.max(b, a + minDuration) };
  if (b < a) return { startMin: Math.min(b, a - minDuration), endMin: a };
  return pointerMin < anchorMin
    ? { startMin: a - minDuration, endMin: a }
    : { startMin: a, endMin: a + minDuration };
}

/** What the create gesture hands back on commit. */
export interface TimelineCreateInput {
  laneId: string;
  startMin: number;
  endMin: number;
  start: Date;
  end: Date;
}

export interface TimelineDragOpts {
  /** the scrollable canvas the rows are painted into */
  canvasRef: React.RefObject<HTMLDivElement | null>;
  /** the horizontally-scrolling ancestor auto-scroll nudges; omit to disable auto-scroll */
  scrollRef?: React.RefObject<HTMLElement | null>;
  /**
   * the draft node the component owns and places in its own DOM — the
   * controller ruling for this task: the hook writes to it, the component
   * mounts it.
   */
  draftRef: React.RefObject<HTMLElement | null>;
  window: TimelineWindow;
  lanes: readonly Lane[];
  /** default row height for a lane that doesn't declare its own */
  rowHeight: number;
  snapMinutes: number;
  minDurationMinutes: number;
  /** commits the draft, returning the id of the created placement */
  commitCreate: (input: TimelineCreateInput) => string;
  openEditor: (id: string) => void;
  /** fired on a plain click (no movement) on empty canvas */
  onCanvasClick?: (pos: { clientX: number; clientY: number }) => void;
}

interface CreateDrag {
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  laneIndex: number;
  anchorMin: number;
  moved: boolean;
}

interface Shared {
  drag: CreateDrag | null;
  raf: number;
  pointer: { x: number; y: number };
  press: LongPressState | null;
}

const capturePointer = (el: Element, pointerId: number) => {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* uncapturable pointer */
  }
};

function createTimelineDragEngine(optsRef: { readonly current: TimelineDragOpts }) {
  const s: Shared = {
    drag: null,
    raf: 0,
    pointer: { x: 0, y: 0 },
    press: null,
  };

  // -- geometry --------------------------------------------------------------

  const axis = () => createHorizontalAxis(optsRef.current.window);

  const canvasRect = () => optsRef.current.canvasRef.current?.getBoundingClientRect() ?? null;

  /** cumulative (top, height) per lane, top-down — lane heights vary, so this can't be a division */
  function rowOffsets() {
    const { lanes, rowHeight } = optsRef.current;
    let y = 0;
    return lanes.map((lane) => {
      const height = lane.height ?? rowHeight;
      const top = y;
      y += height;
      return { top, height };
    });
  }

  function laneIndexAt(y: number, rows: { top: number; height: number }[]): number {
    if (rows.length === 0) return 0;
    for (let i = 0; i < rows.length; i++) {
      if (y < rows[i].top + rows[i].height) return i;
    }
    return rows.length - 1;
  }

  function rowOf(laneIndex: number, rows: { top: number; height: number }[]) {
    return rows[laneIndex] ?? { top: 0, height: optsRef.current.rowHeight };
  }

  // -- publish / frame ---------------------------------------------------------

  function publish(type: "drag:start" | "drag:frame", frame: DragFrame) {
    craftBus.emit({ type, frame });
  }

  function endPublish(frame: DragFrame, cancelled: boolean) {
    craftBus.emit({ type: "drag:end", frame, cancelled });
  }

  function autoScroll() {
    const scroll = optsRef.current.scrollRef?.current;
    if (!scroll) return;
    const r = scroll.getBoundingClientRect();
    const dv = autoScrollDelta(r, s.pointer, "x", EDGE_ZONE, EDGE_MAX_V);
    if (dv !== 0) scroll.scrollLeft += dv;
  }

  /** the snapped span the pointer names right now, clamped to the window */
  function currentSpan(d: CreateDrag) {
    const rect = canvasRect();
    const a = axis();
    const rawPointerMin = rect ? a.pxToMinutes(s.pointer.x - rect.left) : d.anchorMin;
    return createDraft({
      anchorMin: d.anchorMin,
      pointerMin: a.clamp(rawPointerMin),
      snap: optsRef.current.snapMinutes,
      minDuration: optsRef.current.minDurationMinutes,
    });
  }

  function frameOf(d: CreateDrag, span: { startMin: number; endMin: number }): DragFrame {
    const a = axis();
    const row = rowOf(d.laneIndex, rowOffsets());
    return {
      kind: "create",
      id: "draft",
      velocity: 0,
      rect: {
        x: a.toPx(span.startMin),
        y: row.top,
        width: a.durationToPx(span.endMin - span.startMin),
        height: row.height,
      },
      startMin: span.startMin,
      endMin: span.endMin,
      dayIndex: d.laneIndex,
      pointer: { ...s.pointer },
    };
  }

  function renderDraft(d: CreateDrag, span: { startMin: number; endMin: number }) {
    const node = optsRef.current.draftRef.current;
    if (!node) return;
    const a = axis();
    const row = rowOf(d.laneIndex, rowOffsets());
    node.style.left = `${a.toPx(span.startMin)}px`;
    node.style.width = `${Math.max(2, a.durationToPx(span.endMin - span.startMin))}px`;
    node.style.top = `${row.top}px`;
    node.style.height = `${row.height}px`;
  }

  // -- rAF loop ----------------------------------------------------------------

  function tick() {
    const d = s.drag;
    if (!d) return;

    // the long-press clock rides the rAF loop, same as the calendar engine
    if (s.press) {
      const next = longPressTick(s.press, performance.now());
      if (next !== s.press) {
        s.press = next;
        if (next.phase === "armed") {
          engage(d);
          if (!s.drag) return;
        }
      }
    }

    if (d.moved) {
      autoScroll();
      const span = currentSpan(d);
      renderDraft(d, span);
      publish("drag:frame", frameOf(d, span));
    }
    s.raf = requestAnimationFrame(tick);
  }

  function startLoop() {
    cancelAnimationFrame(s.raf);
    s.raf = requestAnimationFrame(tick);
  }

  function stopLoop() {
    cancelAnimationFrame(s.raf);
    s.raf = 0;
  }

  // -- lifecycle -----------------------------------------------------------

  function engage(d: CreateDrag) {
    d.moved = true;
    const node = optsRef.current.draftRef.current;
    if (node) {
      renderDraft(d, currentSpan(d));
      node.removeAttribute("hidden");
    }
    publish("drag:start", frameOf(d, currentSpan(d)));
  }

  function cleanup(d: CreateDrag) {
    stopLoop();
    s.drag = null;
    s.press = null;
    try {
      d.captureEl.releasePointerCapture(d.pointerId);
    } catch {
      /* already released */
    }
  }

  // a scroll (touch moved pre-arm) or Escape: nothing should be left behind
  function abandon(d: CreateDrag) {
    cleanup(d);
    optsRef.current.draftRef.current?.setAttribute("hidden", "");
  }

  function finish(d: CreateDrag, commit: boolean) {
    const span = currentSpan(d);
    const frame = frameOf(d, span);
    const node = optsRef.current.draftRef.current;
    const moved = d.moved;
    const wasClick = !moved;
    cleanup(d);
    node?.setAttribute("hidden", "");

    if (!commit || !moved) {
      endPublish(frame, true);
      if (wasClick) optsRef.current.onCanvasClick?.({ clientX: s.pointer.x, clientY: s.pointer.y });
      return;
    }

    const lane = optsRef.current.lanes[d.laneIndex];
    endPublish(frame, false);
    if (!lane) return;
    const w = optsRef.current.window;
    const id = optsRef.current.commitCreate({
      laneId: lane.id,
      startMin: span.startMin,
      endMin: span.endMin,
      start: instantAtMinute(w, span.startMin),
      end: instantAtMinute(w, span.endMin),
    });
    optsRef.current.openEditor(id);
  }

  // -- pointerdown -----------------------------------------------------------

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    if ((e.target as HTMLElement).closest("[data-cal-event]")) return;
    const canvas = optsRef.current.canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const el = e.currentTarget;
    // explicit capture on touch too — implicit capture doesn't survive a rebuilt canvas
    capturePointer(el, e.pointerId);
    s.pointer = { x: e.clientX, y: e.clientY };
    const laneIndex = laneIndexAt(e.clientY - rect.top, rowOffsets());
    const anchorMin = axis().clamp(axis().pxToMinutes(e.clientX - rect.left));
    const d: CreateDrag = {
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      laneIndex,
      anchorMin,
      moved: false,
    };
    s.drag = d;
    s.press = wantsLongPress(e.pointerType)
      ? beginLongPress(e.clientX, e.clientY, performance.now(), {
          delayMs: LONG_PRESS_MS,
          movePx: DRAG_THRESHOLD_PX,
        })
      : null;
    startLoop();
  };

  // Move and resize aren't in scope for this task (Tasks 12/13 add them); an
  // event pointerdown just keeps the gesture from also starting a canvas
  // create underneath it.
  const onEventPointerDown = (e: React.PointerEvent<HTMLElement>, _event: PlacedEvent) => {
    e.stopPropagation();
  };

  // -- global listeners --------------------------------------------------------

  const attach = () => {
    function onMove(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      s.pointer = { x: e.clientX, y: e.clientY };

      if (s.press) {
        const next = longPressMove(s.press, e.clientX, e.clientY);
        if (next !== s.press) {
          s.press = next;
          if (next.phase === "cancelled") {
            abandon(d);
            return;
          }
        }
        // touch waits for the hold to arm; movement alone never starts the drag
        return;
      }

      if (!d.moved) {
        const dist = Math.hypot(e.clientX - d.downX, e.clientY - d.downY);
        if (dist >= DRAG_THRESHOLD_PX) engage(d);
      }
    }

    function onUp(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      finish(d, true);
    }

    function onCancel(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.moved) abandon(d);
      else finish(d, false);
    }

    function onKey(e: KeyboardEvent) {
      const d = s.drag;
      if (!d) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(d, false);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, { capture: true });

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, { capture: true });
      stopLoop();
    };
  };

  return { onCanvasPointerDown, onEventPointerDown, attach };
}

export type TimelineDragEngine = ReturnType<typeof createTimelineDragEngine>;

/** One engine per mount; options are read through a ref, so nothing here re-renders or re-binds. */
export function useTimelineDrag(opts: TimelineDragOpts) {
  const optsRef = useLatest(opts);
  const [engine] = useState(() => createTimelineDragEngine(optsRef));
  useEffect(() => engine.attach(), [engine]);
  return {
    onCanvasPointerDown: engine.onCanvasPointerDown,
    onEventPointerDown: engine.onEventPointerDown,
  };
}
