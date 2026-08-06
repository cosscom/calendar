"use client";

/**
 * use-drag-engine — the pointer state machine behind every calendar gesture.
 *
 * Rules this file lives by:
 *  - pointerdown + setPointerCapture, one state object, one rAF loop
 *  - transforms are written straight to DOM nodes; React sees NOTHING until drop
 *  - every frame publishes to craftBus (velocity, snapped rect) for the
 *    shader layer + design-mode inspector
 *  - settle/cancel springs run through element.animate (WAAPI) so they can be
 *    sampled later; no CSS transitions on transform during a drag
 */

import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { craftBus, type DragFrame, type DragKind } from "@/lib/craft-bus";
import {
  clampMinutes,
  DAY_END_HOUR,
  DRAG_THRESHOLD_PX,
  MIN_EVENT_MIN,
  minutesToPx,
  pxToMinutes,
  SNAP_FINE_MIN,
  SNAP_MIN,
  snapMinutes,
  formatRange,
  type CalEvent,
} from "@/lib/calendar-types";

const DAY_COUNT = 7;
const EDGE_ZONE = 56; // px from scroll edge where auto-scroll engages
const EDGE_MAX_V = 14; // px per frame at full ramp
const EASE = 0.38; // per-frame lerp toward the snapped target — the visible magnetism
const LABEL_FLIP_H = 28; // below this height the draft label moves outside

/** Damped-spring sampled into a CSS linear() easing so WAAPI can play it. */
export function springLinear(stiffness = 380, damping = 30, samples = 40): string {
  const stops: string[] = [];
  let x = 0;
  let v = 0;
  const dt = 1 / 60;
  // run to rest, collect normalized progress
  const frames: number[] = [];
  for (let i = 0; i < 120; i++) {
    const a = stiffness * (1 - x) - damping * v;
    v += a * dt;
    x += v * dt;
    frames.push(x);
    if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.001) break;
  }
  const step = Math.max(1, Math.floor(frames.length / samples));
  for (let i = 0; i < frames.length; i += step) stops.push(frames[i].toFixed(4));
  stops.push("1");
  return `linear(0, ${stops.join(", ")})`;
}

const SPRING = springLinear();
const SPRING_MS = 320;

function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---------------------------------------------------------------------------

interface CreateDrag {
  kind: "create";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  dayIndex: number;
  /** anchor = the snapped minute where the drag began; the fixed edge */
  anchorRawY: number;
  moved: boolean;
  // visual state (eased)
  vTop: number;
  vHeight: number;
}

interface MoveDrag {
  kind: "move";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  event: CalEvent;
  node: HTMLElement;
  ghost: HTMLElement;
  timeEl: HTMLElement | null;
  originTop: number;
  originLeft: number;
  grabOffsetY: number;
  moved: boolean;
  cancelled: boolean;
  // visual deltas (eased, applied as transform)
  vDx: number;
  vDy: number;
  // committed snapped target
  targetDayIndex: number;
  targetStartMin: number;
}

interface ResizeDrag {
  kind: "resize";
  /** which edge is being dragged */
  edge: "start" | "end";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  event: CalEvent;
  node: HTMLElement;
  timeEl: HTMLElement | null;
  moved: boolean;
  cancelled: boolean;
  // visual state (eased px)
  vTop: number;
  vHeight: number;
  // committed snapped target
  targetStartMin: number;
  targetEndMin: number;
}

type Drag = CreateDrag | MoveDrag | ResizeDrag;

interface Shared {
  drag: Drag | null;
  raf: number;
  pointer: { x: number; y: number };
  lastPointer: { x: number; y: number; t: number };
  velocity: number; // EMA px/s
  altHeld: boolean;
  reduced: boolean;
}

export interface DragEngineOpts {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<HTMLDivElement | null>;
  /** select an event id (click, or right after create) */
  openEditor: (id: string) => void;
  /** a true click (never crossed the threshold) landed on empty grid */
  onCanvasClick?: () => void;
  commitCreate: (draft: { dayIndex: number; startMin: number; endMin: number }) => string;
  commitMove: (id: string, patch: { dayIndex: number; startMin: number }) => void;
  commitResize: (id: string, patch: { startMin: number; endMin: number }) => void;
}

export function useDragEngine(opts: DragEngineOpts) {
  const s = useRef<Shared>({
    drag: null,
    raf: 0,
    pointer: { x: 0, y: 0 },
    lastPointer: { x: 0, y: 0, t: 0 },
    velocity: 0,
    altHeld: false,
    reduced: false,
  }).current;

  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  // -- geometry ------------------------------------------------------------

  const geom = useCallback(() => {
    const canvas = optsRef.current.canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const colWidth = rect.width / DAY_COUNT;
    return { canvas, rect, colWidth };
  }, []);

  const snapStep = () => (s.altHeld ? SNAP_FINE_MIN : SNAP_MIN);

  // -- shared frame helpers ------------------------------------------------

  function trackVelocity(x: number, y: number) {
    const now = performance.now();
    const lp = s.lastPointer;
    if (lp.t > 0) {
      const dt = Math.max(1, now - lp.t);
      const dist = Math.hypot(x - lp.x, y - lp.y);
      const inst = (dist / dt) * 1000;
      s.velocity = s.velocity * 0.8 + inst * 0.2;
    }
    s.lastPointer = { x, y, t: now };
    s.pointer = { x, y };
  }

  function publish(type: "drag:start" | "drag:frame", frame: DragFrame) {
    craftBus.emit({ type, frame });
  }

  function endPublish(frame: DragFrame, cancelled: boolean) {
    craftBus.emit({ type: "drag:end", frame, cancelled });
  }

  function autoScroll() {
    const scroll = optsRef.current.scrollRef.current;
    if (!scroll) return;
    const r = scroll.getBoundingClientRect();
    const y = s.pointer.y;
    const topD = y - r.top;
    const botD = r.bottom - y;
    // velocity ramps with proximity — quadratic, not binary
    if (topD < EDGE_ZONE && topD > -40) {
      const t = 1 - Math.max(0, topD) / EDGE_ZONE;
      scroll.scrollTop -= EDGE_MAX_V * t * t;
    } else if (botD < EDGE_ZONE && botD > -40) {
      const t = 1 - Math.max(0, botD) / EDGE_ZONE;
      scroll.scrollTop += EDGE_MAX_V * t * t;
    }
  }

  // -- create flow ---------------------------------------------------------

  function createFrame(d: CreateDrag): DragFrame {
    const { colWidth } = geom();
    const startMin = pxToMinutes(d.vTop);
    return {
      kind: "create" as DragKind,
      id: "draft",
      velocity: s.velocity,
      rect: { x: d.dayIndex * colWidth, y: d.vTop, width: colWidth, height: d.vHeight },
      startMin: Math.round(startMin),
      endMin: Math.round(startMin + pxToMinutes(d.vHeight)),
      dayIndex: d.dayIndex,
      pointer: { ...s.pointer },
    };
  }

  function createTargets(d: CreateDrag) {
    const { rect } = geom();
    const rawY = s.pointer.y - rect.top;
    const step = snapStep();
    const anchorMin = clampMinutes(snapMinutes(pxToMinutes(d.anchorRawY), step));
    const curMin = clampMinutes(snapMinutes(pxToMinutes(rawY), step));
    let startMin = Math.min(anchorMin, curMin);
    let endMin = Math.max(anchorMin, curMin);
    if (endMin - startMin < MIN_EVENT_MIN) {
      // zero-length while hovering the anchor: show a minimum block, anchored
      // in the drag direction (below anchor until the drag inverts)
      if (curMin < anchorMin) startMin = endMin - MIN_EVENT_MIN;
      else endMin = startMin + MIN_EVENT_MIN;
    }
    return { startMin: clampMinutes(startMin), endMin: clampMinutes(endMin), inverted: curMin < anchorMin };
  }

  function renderDraft(d: CreateDrag) {
    const draft = optsRef.current.draftRef.current;
    if (!draft) return;
    const t = createTargets(d);
    const targetTop = minutesToPx(t.startMin);
    const targetH = minutesToPx(t.endMin - t.startMin);
    if (s.reduced) {
      d.vTop = targetTop;
      d.vHeight = targetH;
    } else {
      // ease toward the snap target — the magnetism you can see
      d.vTop += (targetTop - d.vTop) * EASE;
      d.vHeight += (targetH - d.vHeight) * EASE;
      if (Math.abs(targetTop - d.vTop) < 0.5) d.vTop = targetTop;
      if (Math.abs(targetH - d.vHeight) < 0.5) d.vHeight = targetH;
    }
    draft.style.left = `${d.dayIndex * (100 / DAY_COUNT)}%`;
    draft.style.width = `calc(${100 / DAY_COUNT}% - 5px)`;
    draft.style.transform = `translateY(${d.vTop}px)`;
    draft.style.height = `${Math.max(6, d.vHeight)}px`;
    const label = draft.querySelector<HTMLElement>("[data-slot=draft-label]");
    if (label) {
      label.textContent = formatRange(t.startMin, t.endMin);
      const outside = targetH < LABEL_FLIP_H ? (t.inverted ? "top" : "bottom") : "";
      if (outside) draft.setAttribute("data-label-outside", outside);
      else draft.removeAttribute("data-label-outside");
    }
  }

  // -- move flow -----------------------------------------------------------

  function moveFrame(d: MoveDrag): DragFrame {
    const { colWidth } = geom();
    const duration = d.event.endMin - d.event.startMin;
    return {
      kind: "move",
      id: d.event.id,
      velocity: s.velocity,
      rect: {
        x: d.originLeft + d.vDx,
        y: d.originTop + d.vDy,
        width: colWidth,
        height: minutesToPx(duration),
      },
      startMin: d.targetStartMin,
      endMin: d.targetStartMin + duration,
      dayIndex: d.targetDayIndex,
      pointer: { ...s.pointer },
    };
  }

  function moveTargets(d: MoveDrag) {
    const { rect, colWidth } = geom();
    const duration = d.event.endMin - d.event.startMin;
    const pointerY = s.pointer.y - rect.top;
    const pointerX = s.pointer.x - rect.left;
    const rawTop = pointerY - d.grabOffsetY;
    const step = snapStep();
    const startMin = Math.max(
      0,
      Math.min(DAY_END_HOUR * 60 - duration, snapMinutes(pxToMinutes(rawTop), step)),
    );
    const dayIndex = Math.max(0, Math.min(DAY_COUNT - 1, Math.floor(pointerX / colWidth)));
    d.targetStartMin = startMin;
    d.targetDayIndex = dayIndex;
    return {
      dx: dayIndex * colWidth - d.originLeft,
      dy: minutesToPx(startMin) - d.originTop,
    };
  }

  function renderMove(d: MoveDrag) {
    const t = moveTargets(d);
    if (s.reduced) {
      d.vDx = t.dx;
      d.vDy = t.dy;
    } else {
      d.vDx += (t.dx - d.vDx) * EASE;
      d.vDy += (t.dy - d.vDy) * EASE;
      if (Math.abs(t.dx - d.vDx) < 0.5) d.vDx = t.dx;
      if (Math.abs(t.dy - d.vDy) < 0.5) d.vDy = t.dy;
    }
    d.node.style.transform = `translate(${d.vDx}px, ${d.vDy}px)`;
    if (d.timeEl) {
      const duration = d.event.endMin - d.event.startMin;
      d.timeEl.textContent = formatRange(d.targetStartMin, d.targetStartMin + duration);
    }
  }

  // -- resize flow ---------------------------------------------------------

  function resizeFrame(d: ResizeDrag): DragFrame {
    const { colWidth } = geom();
    return {
      kind: (d.edge === "start" ? "resize-start" : "resize-end") as DragKind,
      id: d.event.id,
      velocity: s.velocity,
      rect: {
        x: d.event.dayIndex * colWidth,
        y: d.vTop,
        width: colWidth,
        height: d.vHeight,
      },
      startMin: d.targetStartMin,
      endMin: d.targetEndMin,
      dayIndex: d.event.dayIndex,
      pointer: { ...s.pointer },
    };
  }

  function resizeTargets(d: ResizeDrag) {
    const { rect } = geom();
    const pointerY = s.pointer.y - rect.top;
    const step = snapStep();
    const min = clampMinutes(snapMinutes(pxToMinutes(pointerY), step));
    if (d.edge === "start") {
      d.targetStartMin = Math.min(min, d.event.endMin - MIN_EVENT_MIN);
      d.targetEndMin = d.event.endMin;
    } else {
      d.targetStartMin = d.event.startMin;
      d.targetEndMin = Math.max(min, d.event.startMin + MIN_EVENT_MIN);
    }
    return {
      top: minutesToPx(d.targetStartMin),
      height: minutesToPx(d.targetEndMin - d.targetStartMin),
    };
  }

  function renderResize(d: ResizeDrag) {
    const t = resizeTargets(d);
    if (s.reduced) {
      d.vTop = t.top;
      d.vHeight = t.height;
    } else {
      d.vTop += (t.top - d.vTop) * EASE;
      d.vHeight += (t.height - d.vHeight) * EASE;
      if (Math.abs(t.top - d.vTop) < 0.5) d.vTop = t.top;
      if (Math.abs(t.height - d.vHeight) < 0.5) d.vHeight = t.height;
    }
    d.node.style.top = `${d.vTop}px`;
    d.node.style.height = `${Math.max(d.vHeight - 2, 14)}px`;
    if (d.timeEl)
      d.timeEl.textContent = formatRange(d.targetStartMin, d.targetEndMin);
  }

  // -- rAF loop ------------------------------------------------------------

  function tick() {
    const d = s.drag;
    if (!d) return;
    // nothing — not even auto-scroll — happens before the intent threshold
    if (d.moved) autoScroll();
    // velocity decays toward 0 when the pointer holds still
    s.velocity *= 0.92;
    if (d.moved) {
      if (d.kind === "create") {
        renderDraft(d);
        publish("drag:frame", createFrame(d));
      } else if (d.kind === "move") {
        renderMove(d);
        publish("drag:frame", moveFrame(d));
      } else {
        renderResize(d);
        publish("drag:frame", resizeFrame(d));
      }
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

  // -- lifecycle: create ---------------------------------------------------

  const onCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || s.drag) return;
    // ignore pointerdowns that begin on an event block
    if ((e.target as HTMLElement).closest("[data-cal-event]")) return;
    const { rect } = geom();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    const colWidth = rect.width / DAY_COUNT;
    const d: CreateDrag = {
      kind: "create",
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      dayIndex: Math.max(0, Math.min(DAY_COUNT - 1, Math.floor((e.clientX - rect.left) / colWidth))),
      anchorRawY: e.clientY - rect.top,
      moved: false,
      vTop: 0,
      vHeight: 0,
    };
    s.drag = d;
    startLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -- lifecycle: move -----------------------------------------------------

  const onEventPointerDown = useCallback((e: React.PointerEvent<HTMLElement>, event: CalEvent) => {
    if (e.button !== 0 || s.drag) return;
    e.stopPropagation();
    const node = e.currentTarget as HTMLElement;
    node.setPointerCapture(e.pointerId);
    const { rect } = geom();
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    // a pointerdown on a resize handle starts a resize, not a move
    const edge = (e.target as HTMLElement).closest<HTMLElement>("[data-resize-edge]")
      ?.dataset.resizeEdge as "start" | "end" | undefined;
    if (edge) {
      const d: ResizeDrag = {
        kind: "resize",
        edge,
        pointerId: e.pointerId,
        captureEl: node,
        downX: e.clientX,
        downY: e.clientY,
        event,
        node,
        timeEl: node.querySelector<HTMLElement>("[data-slot=event-time]"),
        moved: false,
        cancelled: false,
        vTop: minutesToPx(event.startMin),
        vHeight: minutesToPx(event.endMin - event.startMin),
        targetStartMin: event.startMin,
        targetEndMin: event.endMin,
      };
      s.drag = d;
      startLoop();
      return;
    }
    const colWidth = rect.width / DAY_COUNT;
    const originTop = minutesToPx(event.startMin);
    const originLeft = event.dayIndex * colWidth;
    const d: MoveDrag = {
      kind: "move",
      pointerId: e.pointerId,
      captureEl: node,
      downX: e.clientX,
      downY: e.clientY,
      event,
      node,
      ghost: null as unknown as HTMLElement,
      timeEl: node.querySelector<HTMLElement>("[data-slot=event-time]"),
      originTop,
      originLeft,
      grabOffsetY: e.clientY - rect.top - originTop,
      moved: false,
      cancelled: false,
      vDx: 0,
      vDy: 0,
      targetDayIndex: event.dayIndex,
      targetStartMin: event.startMin,
    };
    s.drag = d;
    startLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -- engage (threshold crossed) -----------------------------------------

  function engage(d: Drag) {
    d.moved = true;
    if (d.kind === "create") {
      const draft = optsRef.current.draftRef.current;
      if (draft) {
        const t = createTargets(d);
        d.vTop = minutesToPx(t.startMin);
        d.vHeight = minutesToPx(t.endMin - t.startMin);
        draft.removeAttribute("hidden");
      }
      publish("drag:start", createFrame(d));
    } else if (d.kind === "resize") {
      d.node.setAttribute("data-resizing", "");
      document.body.setAttribute("data-cal-resizing", "");
      publish("drag:start", resizeFrame(d));
    } else {
      const node = d.node;
      // origin ghost — a visual clone left behind at 0.4 opacity
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-cal-event");
      ghost.setAttribute("data-cal-ghost", "");
      ghost.style.pointerEvents = "none";
      ghost.style.opacity = "0.4";
      node.parentElement?.insertBefore(ghost, node);
      d.ghost = ghost;
      node.setAttribute("data-dragging", "");
      document.body.setAttribute("data-cal-grabbing", "");
      publish("drag:start", moveFrame(d));
    }
  }

  // -- finish --------------------------------------------------------------

  function cleanup(d: Drag) {
    stopLoop();
    s.drag = null;
    document.body.removeAttribute("data-cal-grabbing");
    document.body.removeAttribute("data-cal-resizing");
    try {
      d.captureEl.releasePointerCapture(d.pointerId);
    } catch {
      /* already released */
    }
  }

  function finishCreate(d: CreateDrag, commit: boolean) {
    const draft = optsRef.current.draftRef.current;
    const t = createTargets(d);
    const frame = createFrame(d);
    cleanup(d);
    if (!commit || t.endMin - t.startMin < MIN_EVENT_MIN) {
      draft?.setAttribute("hidden", "");
      endPublish(frame, true);
      // a true click on empty grid — let the app deselect
      if (!d.moved) optsRef.current.onCanvasClick?.();
      return;
    }
    const id = optsRef.current.commitCreate({
      dayIndex: d.dayIndex,
      startMin: t.startMin,
      endMin: t.endMin,
    });
    endPublish(frame, false);
    // let the real block paint before the draft disappears — no flicker
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        draft?.setAttribute("hidden", "");
        optsRef.current.openEditor(id);
      }),
    );
  }

  function finishMove(d: MoveDrag, cancelled: boolean) {
    const node = d.node;
    const frame = moveFrame(d);
    cleanup(d);

    const done = () => {
      node.removeAttribute("data-dragging");
      d.ghost?.remove();
    };

    if (cancelled) {
      // spring home — and restore the label the engine overwrote mid-drag
      // (React's vdom didn't change, so it will never fix it for us)
      const from = `translate(${d.vDx}px, ${d.vDy}px)`;
      const restoreLabel = () => {
        if (d.timeEl)
          d.timeEl.textContent = formatRange(d.event.startMin, d.event.endMin);
      };
      endPublish(frame, true);
      if (s.reduced) {
        node.style.transform = "";
        restoreLabel();
        done();
        return;
      }
      const anim = node.animate(
        [{ transform: from }, { transform: "translate(0px, 0px)" }],
        { duration: SPRING_MS, easing: SPRING },
      );
      anim.onfinish = () => {
        node.style.transform = "";
        restoreLabel();
        done();
      };
      return;
    }

    // settle into the snapped cell, then hand the position back to React
    const { colWidth } = geom();
    const finalDx = d.targetDayIndex * colWidth - d.originLeft;
    const finalDy = minutesToPx(d.targetStartMin) - d.originTop;
    const commit = () => {
      // synchronous re-render + transform clear in the same frame → no flicker
      flushSync(() =>
        optsRef.current.commitMove(d.event.id, {
          dayIndex: d.targetDayIndex,
          startMin: d.targetStartMin,
        }),
      );
      node.style.transform = "";
      done();
    };
    endPublish(frame, false);
    if (s.reduced || (Math.abs(finalDx - d.vDx) < 1 && Math.abs(finalDy - d.vDy) < 1)) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { transform: `translate(${d.vDx}px, ${d.vDy}px)` },
        { transform: `translate(${finalDx}px, ${finalDy}px)` },
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING },
    );
    anim.onfinish = commit;
  }

  function finishResize(d: ResizeDrag, cancelled: boolean) {
    const node = d.node;
    const frame = resizeFrame(d);
    cleanup(d);

    const done = () => node.removeAttribute("data-resizing");

    // top/height are REACT-MANAGED inline styles on the block. They must be
    // restored to concrete values, never cleared to "" — clearing removes the
    // style entirely and the block jumps to y=0 (the "all-day" strip) until
    // some unrelated re-render puts it back.
    const restore = (startMin: number, endMin: number) => {
      node.style.top = `${minutesToPx(startMin)}px`;
      node.style.height = `${Math.max(minutesToPx(endMin - startMin) - 2, 14)}px`;
      if (d.timeEl) d.timeEl.textContent = formatRange(startMin, endMin);
    };

    if (!d.moved) {
      // a still click — the engine never wrote anything; touch nothing
      endPublish(frame, true);
      done();
      return;
    }

    if (cancelled) {
      endPublish(frame, true);
      const origTop = minutesToPx(d.event.startMin);
      const origH = Math.max(minutesToPx(d.event.endMin - d.event.startMin) - 2, 14);
      if (s.reduced) {
        restore(d.event.startMin, d.event.endMin);
        done();
        return;
      }
      const anim = node.animate(
        [
          { top: `${d.vTop}px`, height: `${Math.max(d.vHeight - 2, 14)}px` },
          { top: `${origTop}px`, height: `${origH}px` },
        ],
        { duration: SPRING_MS, easing: SPRING },
      );
      anim.onfinish = () => {
        restore(d.event.startMin, d.event.endMin);
        done();
      };
      return;
    }

    const finalTop = minutesToPx(d.targetStartMin);
    const finalH = Math.max(minutesToPx(d.targetEndMin - d.targetStartMin) - 2, 14);
    const commit = () => {
      flushSync(() =>
        optsRef.current.commitResize(d.event.id, {
          startMin: d.targetStartMin,
          endMin: d.targetEndMin,
        }),
      );
      restore(d.targetStartMin, d.targetEndMin);
      done();
    };
    endPublish(frame, false);
    if (s.reduced || (Math.abs(finalTop - d.vTop) < 1 && Math.abs(finalH - (d.vHeight - 2)) < 1)) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { top: `${d.vTop}px`, height: `${Math.max(d.vHeight - 2, 14)}px` },
        { top: `${finalTop}px`, height: `${finalH}px` },
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING },
    );
    anim.onfinish = commit;
  }

  // -- global listeners ----------------------------------------------------

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      s.altHeld = e.altKey;
      trackVelocity(e.clientX, e.clientY);
      if (!d.moved) {
        // intent threshold: nothing exists until the pointer commits
        const dist = Math.hypot(e.clientX - d.downX, e.clientY - d.downY);
        if (dist >= DRAG_THRESHOLD_PX) engage(d);
      }
    }

    function onUp(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      if (d.kind === "create") {
        finishCreate(d, d.moved);
      } else if (d.kind === "resize") {
        const wasClick = !d.moved;
        finishResize(d, d.cancelled);
        // a still click on the handle is just a click on the event
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else {
        const wasClick = !d.moved;
        finishMove(d, d.cancelled || !d.moved);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      }
    }

    function onCancel(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      if (d.kind === "create") finishCreate(d, false);
      else if (d.kind === "resize") finishResize(d, true);
      else finishMove(d, true);
    }

    function onKey(e: KeyboardEvent) {
      const d = s.drag;
      if (e.key === "Alt") s.altHeld = e.type === "keydown";
      if (!d) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (d.kind === "create") finishCreate(d, false);
        else if (d.kind === "resize") finishResize(d, true);
        else finishMove(d, true);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    // capture phase: while a drag is live the engine must see Escape before
    // any focused element (panel input, Base UI) can swallow it — otherwise
    // the drag survives the "cancel" and the next pointerup commits it
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keyup", onKey, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keyup", onKey, { capture: true });
      stopLoop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { onCanvasPointerDown, onEventPointerDown };
}
