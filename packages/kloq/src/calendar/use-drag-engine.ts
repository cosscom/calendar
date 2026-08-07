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
import { craftBus, type DragFrame, type DragKind } from "../lib/craft-bus";
import {
  DRAG_THRESHOLD_PX,
  snapMinutes,
  formatDaySpan,
  type PlacedEvent,
  type ViewDescriptor,
} from "../lib/calendar-types";
import type { KloqSettings } from "../lib/calendar-config";

// column count comes from the live view descriptor (see DragEngineOpts.view)
const EDGE_ZONE = 56; // px from scroll edge where auto-scroll engages
const EDGE_MAX_V = 14; // px per frame at full ramp
const EASE = 0.38; // per-frame lerp toward the snapped target — the visible magnetism
const LABEL_FLIP_H = 28; // below this height the draft label moves outside
const LANE_ROW_H = 22; // all-day chip height (px)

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

/**
 * Keyboard motion gets a SHORTER spring than pointer motion — a keypress has
 * no physical momentum to honor, so the settle is ~180ms and snappier.
 */
export const KEYBOARD_SPRING = springLinear(700, 36);
export const KEYBOARD_SPRING_MS = 180;

/** px window inside which an edge magnetically aligns to another event's edge */
const ALIGN_PX = 4;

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
  /** crossing into another day column promotes the draft to an all-day span */
  mode: "timed" | "allday";
  /** day column currently under the pointer */
  curDay: number;
  // visual state (eased) — grid draft
  vTop: number;
  vHeight: number;
  // visual state (eased) — lane chip, used while mode === "allday"
  vLeft: number;
  vWidth: number;
}

interface LaneCreateDrag {
  kind: "lane-create";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  /** the fixed day where the drag began */
  anchorDay: number;
  curDay: number;
  moved: boolean;
  // eased px within the lane
  vLeft: number;
  vWidth: number;
}

interface LaneMoveDrag {
  kind: "lane-move";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  event: PlacedEvent;
  node: HTMLElement;
  ghost: HTMLElement | null;
  /** pointer's day minus the chip's start day at grab time — the weld */
  grabOffsetDays: number;
  moved: boolean;
  cancelled: boolean;
  vDx: number;
  targetStartDay: number;
}

interface LaneResizeDrag {
  kind: "lane-resize";
  edge: "left" | "right";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  event: PlacedEvent;
  node: HTMLElement;
  moved: boolean;
  cancelled: boolean;
  // eased px within the lane
  vLeft: number;
  vWidth: number;
  targetStartDay: number;
  targetEndDay: number;
}

interface MoveDrag {
  kind: "move";
  pointerId: number;
  captureEl: HTMLElement;
  downX: number;
  downY: number;
  event: PlacedEvent;
  node: HTMLElement;
  ghost: HTMLElement;
  timeEl: HTMLElement | null;
  originTop: number;
  originLeft: number;
  grabOffsetY: number;
  moved: boolean;
  cancelled: boolean;
  /** ⌥ held mid-move — the drag becomes a duplicate, reversibly */
  dup: boolean;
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
  event: PlacedEvent;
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

type Drag = CreateDrag | MoveDrag | ResizeDrag | LaneCreateDrag | LaneMoveDrag | LaneResizeDrag;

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
  /**
   * Live view descriptor. The engine (and every day index it produces —
   * frames, commits) works in COLUMN space; the caller materialises real
   * instants from those columns at the commit boundary.
   */
  view: ViewDescriptor;
  /**
   * Resolved geometry + formatting (`hourHeight`, the clipped day range, the
   * snap steps, the minimum event, the clock format).
   *
   * It arrives as a prop rather than through `useKloqSettings()` on purpose:
   * the engine reads it from `optsRef.current` inside the rAF loop, and a
   * hook read would be a render-time value the loop couldn't see change. The
   * object is stable per render — `createSettings` runs in a `useMemo` — so a
   * frame does a property read, never a rebuild.
   */
  settings: KloqSettings;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<HTMLDivElement | null>;
  /** the all-day lane's column area (aligned with the grid's day columns) */
  laneRef: React.RefObject<HTMLDivElement | null>;
  /** the draft chip inside the lane, engine-driven like draftRef */
  laneDraftRef: React.RefObject<HTMLDivElement | null>;
  /** select an event id (click, or right after create) */
  openEditor: (id: string) => void;
  /** a true click (never crossed the threshold) landed on empty grid */
  onCanvasClick?: () => void;
  commitCreate: (draft: {
    dayIndex: number;
    startMin: number;
    endMin: number;
    allDay?: boolean;
    endDayIndex?: number;
  }) => string;
  commitMove: (id: string, patch: { dayIndex: number; startMin: number }) => void;
  commitResize: (id: string, patch: { startMin: number; endMin: number }) => void;
  /** all-day chip moved or resized to a new day span */
  commitSpan: (id: string, patch: { dayIndex: number; endDayIndex: number }) => void;
  /** ⌥-drag: clone `sourceId` at the drop target; the original never moves */
  commitDuplicate: (
    sourceId: string,
    patch: { dayIndex: number; startMin: number },
  ) => string;
  /**
   * Timed events currently placed in the view — the alignment-guide
   * candidates. Called from inside the rAF loop, so it must return a
   * STABLE array: allocating a fresh filter here allocates one per frame
   * of every move and resize.
   */
  getTimedEvents: () => PlacedEvent[];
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

  /** visible column count, always current */
  const vc = () => optsRef.current.view.dayCount;

  /**
   * Live geometry + formatting. A property read off the options ref — the
   * same cost as reading a module constant was, and the object is rebuilt
   * only when a config prop actually changes, never per frame.
   */
  const g = () => optsRef.current.settings;

  // -- geometry ------------------------------------------------------------

  const geom = useCallback(() => {
    const canvas = optsRef.current.canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const colWidth = rect.width / vc();
    return { canvas, rect, colWidth };
  }, []);

  /** Lane geometry — same day columns as the grid, different element. */
  const laneGeom = useCallback(() => {
    const lane = optsRef.current.laneRef.current!;
    const rect = lane.getBoundingClientRect();
    const colWidth = rect.width / vc();
    return { lane, rect, colWidth };
  }, []);

  const dayFromX = (x: number, rect: DOMRect, colWidth: number) =>
    Math.max(0, Math.min(vc() - 1, Math.floor((x - rect.left) / colWidth)));

  /** Concrete lane-chip left/width for a day span, in lane px. */
  const spanPx = (startDay: number, endDay: number, colWidth: number) => ({
    left: startDay * colWidth + 2,
    width: (endDay - startDay + 1) * colWidth - 5,
  });

  /** The React-managed calc() styles a chip must be restored to. */
  const chipStyles = (startDay: number, endDay: number) => ({
    left: `calc(${(startDay / vc()) * 100}% + 2px)`,
    width: `calc(${((endDay - startDay + 1) / vc()) * 100}% - 5px)`,
  });

  const snapStep = () => (s.altHeld ? g().snapFineMinutes : g().snapMinutes);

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
    if (d.mode === "allday") {
      // rect is in LANE coordinates while promoted
      const lo = Math.min(d.dayIndex, d.curDay);
      const hi = Math.max(d.dayIndex, d.curDay);
      return {
        kind: "create" as DragKind,
        id: "draft",
        velocity: s.velocity,
        rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
        startMin: 0,
        endMin: 0,
        dayIndex: lo,
        endDayIndex: hi,
        pointer: { ...s.pointer },
      };
    }
    const { colWidth } = geom();
    const startMin = g().pxToMinutes(d.vTop);
    return {
      kind: "create" as DragKind,
      id: "draft",
      velocity: s.velocity,
      rect: { x: d.dayIndex * colWidth, y: d.vTop, width: colWidth, height: d.vHeight },
      startMin: Math.round(startMin),
      endMin: Math.round(startMin + g().pxToDuration(d.vHeight)),
      dayIndex: d.dayIndex,
      pointer: { ...s.pointer },
    };
  }

  function createTargets(d: CreateDrag) {
    const { rect } = geom();
    const rawY = s.pointer.y - rect.top;
    const step = snapStep();
    const anchorMin = g().clampMinutes(snapMinutes(g().pxToMinutes(d.anchorRawY), step));
    const curMin = g().clampMinutes(snapMinutes(g().pxToMinutes(rawY), step));
    let startMin = Math.min(anchorMin, curMin);
    let endMin = Math.max(anchorMin, curMin);
    if (endMin - startMin < g().minEventMinutes) {
      // zero-length while hovering the anchor: show a minimum block, anchored
      // in the drag direction (below anchor until the drag inverts)
      if (curMin < anchorMin) startMin = endMin - g().minEventMinutes;
      else endMin = startMin + g().minEventMinutes;
    }
    return { startMin: g().clampMinutes(startMin), endMin: g().clampMinutes(endMin), inverted: curMin < anchorMin };
  }

  function renderDraft(d: CreateDrag) {
    const draft = optsRef.current.draftRef.current;
    if (!draft) return;

    // which day column is the pointer over? crossing out of the anchor
    // column promotes the draft to an all-day span; crossing back demotes it
    const { rect: canvasRect, colWidth } = geom();
    d.curDay = dayFromX(s.pointer.x, canvasRect, colWidth);
    if (d.mode === "timed" && d.curDay !== d.dayIndex) promoteDraft(d);
    else if (d.mode === "allday" && d.curDay === d.dayIndex) demoteDraft(d);

    if (d.mode === "allday") {
      renderLaneDraft(d);
      return;
    }

    const t = createTargets(d);
    const targetTop = g().minutesToPx(t.startMin);
    const targetH = g().durationToPx(t.endMin - t.startMin);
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
    draft.style.left = `${d.dayIndex * (100 / vc())}%`;
    draft.style.width = `calc(${100 / vc()}% - 5px)`;
    // `translate`, not `transform` — WAAPI morphs animate `transform`, and the
    // two properties compose, so a demotion morph can play over live tracking
    draft.style.translate = `0 ${d.vTop}px`;
    draft.style.height = `${Math.max(6, d.vHeight)}px`;
    const label = draft.querySelector<HTMLElement>("[data-slot=draft-label]");
    if (label) {
      label.textContent = g().formatRange(t.startMin, t.endMin);
      const outside = targetH < LABEL_FLIP_H ? (t.inverted ? "top" : "bottom") : "";
      if (outside) draft.setAttribute("data-label-outside", outside);
      else draft.removeAttribute("data-label-outside");
    }
  }

  /** Lane draft geometry while a promoted (or lane-born) create is live. */
  function renderLaneDraft(d: CreateDrag | LaneCreateDrag) {
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!laneDraft) return;
    const { colWidth } = laneGeom();
    const anchor = d.kind === "create" ? d.dayIndex : d.anchorDay;
    const lo = Math.min(anchor, d.curDay);
    const hi = Math.max(anchor, d.curDay);
    const t = spanPx(lo, hi, colWidth);
    if (s.reduced) {
      d.vLeft = t.left;
      d.vWidth = t.width;
    } else {
      d.vLeft += (t.left - d.vLeft) * EASE;
      d.vWidth += (t.width - d.vWidth) * EASE;
      if (Math.abs(t.left - d.vLeft) < 0.5) d.vLeft = t.left;
      if (Math.abs(t.width - d.vWidth) < 0.5) d.vWidth = t.width;
    }
    laneDraft.style.left = `${d.vLeft}px`;
    laneDraft.style.width = `${d.vWidth}px`;
    const label = laneDraft.querySelector<HTMLElement>("[data-slot=draft-label]");
    if (label) label.textContent = formatDaySpan(lo, hi, optsRef.current.view.namesShort);
  }

  /**
   * Grid draft → lane chip. The morph is continuous: the lane draft appears
   * at its final span and plays a WAAPI transform FROM the grid draft's
   * viewport rect, while the grid draft hides. The pointer weld survives —
   * the chip edge under the pointer keeps tracking the pointer's day.
   */
  function promoteDraft(d: CreateDrag) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!draft || !laneDraft) return;
    const fromRect = draft.getBoundingClientRect();
    d.mode = "allday";
    draft.setAttribute("hidden", "");

    const { rect: laneRect, colWidth } = laneGeom();
    const lo = Math.min(d.dayIndex, d.curDay);
    const hi = Math.max(d.dayIndex, d.curDay);
    const t = spanPx(lo, hi, colWidth);
    d.vLeft = t.left;
    d.vWidth = t.width;
    laneDraft.style.left = `${t.left}px`;
    laneDraft.style.width = `${t.width}px`;
    laneDraft.removeAttribute("hidden");

    if (!s.reduced) {
      // FLIP: from the grid draft's rect to the chip's resting spot
      // the draft chip sits at top: 3px (see [data-cal-lane-draft] css)
      const toRect = {
        x: laneRect.left + t.left,
        y: laneRect.top + 3,
        w: t.width,
        h: LANE_ROW_H,
      };
      laneDraft.style.transformOrigin = "top left";
      laneDraft.animate(
        [
          {
            transform: `translate(${fromRect.left - toRect.x}px, ${fromRect.top - toRect.y}px) scale(${fromRect.width / toRect.w}, ${fromRect.height / toRect.h})`,
          },
          { transform: "none" },
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }

  /** Lane chip → grid draft, the same morph in reverse. */
  function demoteDraft(d: CreateDrag) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!draft || !laneDraft) return;
    const fromRect = laneDraft.getBoundingClientRect();
    d.mode = "timed";
    laneDraft.setAttribute("hidden", "");

    // seed the timed draft at its current snapped geometry so the morph
    // lands exactly where per-frame tracking resumes
    const t = createTargets(d);
    d.vTop = g().minutesToPx(t.startMin);
    d.vHeight = g().durationToPx(t.endMin - t.startMin);
    draft.style.left = `${d.dayIndex * (100 / vc())}%`;
    draft.style.width = `calc(${100 / vc()}% - 5px)`;
    draft.style.translate = `0 ${d.vTop}px`;
    draft.style.height = `${Math.max(6, d.vHeight)}px`;
    draft.removeAttribute("hidden");

    if (!s.reduced) {
      const toRect = draft.getBoundingClientRect();
      draft.style.transformOrigin = "top left";
      // transform composes with the per-frame `translate` writes — the morph
      // plays on top while tracking continues underneath
      draft.animate(
        [
          {
            transform: `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px) scale(${fromRect.width / Math.max(1, toRect.width)}, ${fromRect.height / Math.max(1, toRect.height)})`,
          },
          { transform: "none" },
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }

  // -- alignment guides ----------------------------------------------------
  // Pooled hairlines owned by the engine, written in the rAF loop — React
  // never sees them. When a dragged edge lands within ALIGN_PX of another
  // event's start/end, the snap biases to that minute and a full-width
  // guide flashes at the aligned y.

  const guideEls = useRef<HTMLElement[]>([]).current;

  function guideEl(i: number): HTMLElement | null {
    const canvas = optsRef.current.canvasRef.current;
    if (!canvas) return null;
    while (guideEls.length <= i) {
      const el = document.createElement("div");
      el.className = "cal-align-guide";
      el.setAttribute("hidden", "");
      el.setAttribute("aria-hidden", "true");
      canvas.appendChild(el);
      guideEls.push(el);
    }
    // survive canvas remounts (view switches)
    if (guideEls[i].parentElement !== canvas) canvas.appendChild(guideEls[i]);
    return guideEls[i];
  }

  function showGuides(mins: number[]) {
    for (let i = 0; i < 2; i++) {
      const el = guideEl(i);
      if (!el) continue;
      if (i < mins.length) {
        el.style.top = `${g().minutesToPx(mins[i])}px`;
        el.removeAttribute("hidden");
      } else {
        el.setAttribute("hidden", "");
      }
    }
  }

  /** All other events' edge minutes — the alignment candidates. */
  function alignCandidates(excludeId: string): number[] {
    const out: number[] = [];
    for (const e of optsRef.current.getTimedEvents()) {
      if (e.id === excludeId) continue;
      out.push(e.startMin, e.endMin);
    }
    return out;
  }

  /** Nearest candidate within the magnetic window of `min`, else null. */
  function nearestAligned(min: number, candidates: number[]): number | null {
    const win = g().pxToDuration(ALIGN_PX);
    let best: number | null = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const dist = Math.abs(c - min);
      if (dist <= win && dist < bestD) {
        best = c;
        bestD = dist;
      }
    }
    return best;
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
        height: g().durationToPx(duration),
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
    // ⌥ on a move means duplicate, not fine snap — the grid step stays 15
    const rawStart = g().pxToMinutes(rawTop);
    let startMin = Math.max(
      g().dayStartMin,
      Math.min(g().dayEndMin - duration, snapMinutes(rawStart, g().snapMinutes)),
    );
    // magnetic cross-event alignment: either edge landing near another
    // event's edge wins over the plain grid snap
    const candidates = alignCandidates(d.event.id);
    const aStart = nearestAligned(rawStart, candidates);
    const aEnd = nearestAligned(rawStart + duration, candidates);
    if (aStart !== null || aEnd !== null) {
      const dStart = aStart !== null ? Math.abs(aStart - rawStart) : Infinity;
      const dEnd = aEnd !== null ? Math.abs(aEnd - (rawStart + duration)) : Infinity;
      const aligned = dStart <= dEnd ? aStart! : aEnd! - duration;
      startMin = Math.max(g().dayStartMin, Math.min(g().dayEndMin - duration, aligned));
    }
    const guides: number[] = [];
    if (candidates.includes(startMin)) guides.push(startMin);
    if (candidates.includes(startMin + duration)) guides.push(startMin + duration);
    showGuides(guides);
    const dayIndex = Math.max(0, Math.min(vc() - 1, Math.floor(pointerX / colWidth)));
    d.targetStartMin = startMin;
    d.targetDayIndex = dayIndex;
    return {
      dx: dayIndex * colWidth - d.originLeft,
      dy: g().minutesToPx(startMin) - d.originTop,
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
      d.timeEl.textContent = g().formatRange(d.targetStartMin, d.targetStartMin + duration);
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
    const raw = g().pxToMinutes(pointerY);
    let min = g().clampMinutes(snapMinutes(raw, step));
    // the dragged edge magnetically aligns to other events' edges
    const aligned = nearestAligned(raw, alignCandidates(d.event.id));
    if (aligned !== null) min = g().clampMinutes(aligned);
    if (d.edge === "start") {
      d.targetStartMin = Math.min(min, d.event.endMin - g().minEventMinutes);
      d.targetEndMin = d.event.endMin;
    } else {
      d.targetStartMin = d.event.startMin;
      d.targetEndMin = Math.max(min, d.event.startMin + g().minEventMinutes);
    }
    const movingEdge = d.edge === "start" ? d.targetStartMin : d.targetEndMin;
    showGuides(aligned !== null && aligned === movingEdge ? [movingEdge] : []);
    return {
      top: g().minutesToPx(d.targetStartMin),
      height: g().durationToPx(d.targetEndMin - d.targetStartMin),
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
      d.timeEl.textContent = g().formatRange(d.targetStartMin, d.targetEndMin);
  }

  // -- lane flows (all coords in lane px; frames document this) -----------

  function laneCreateFrame(d: LaneCreateDrag): DragFrame {
    const lo = Math.min(d.anchorDay, d.curDay);
    const hi = Math.max(d.anchorDay, d.curDay);
    return {
      kind: "create",
      id: "draft",
      velocity: s.velocity,
      rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: lo,
      endDayIndex: hi,
      pointer: { ...s.pointer },
    };
  }

  function laneMoveFrame(d: LaneMoveDrag): DragFrame {
    const { colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const t = spanPx(d.targetStartDay, d.targetStartDay + span, colWidth);
    return {
      kind: "move",
      id: d.event.id,
      velocity: s.velocity,
      rect: { x: t.left, y: 0, width: t.width, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: d.targetStartDay,
      endDayIndex: d.targetStartDay + span,
      pointer: { ...s.pointer },
    };
  }

  function laneResizeFrame(d: LaneResizeDrag): DragFrame {
    return {
      kind: d.edge === "left" ? "resize-start" : "resize-end",
      id: d.event.id,
      velocity: s.velocity,
      rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: d.targetStartDay,
      endDayIndex: d.targetEndDay,
      pointer: { ...s.pointer },
    };
  }

  function renderLaneMove(d: LaneMoveDrag) {
    const { rect, colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const pointerDay = dayFromX(s.pointer.x, rect, colWidth);
    d.targetStartDay = Math.max(
      0,
      Math.min(vc() - 1 - span, pointerDay - d.grabOffsetDays),
    );
    const dx = (d.targetStartDay - d.event.dayIndex) * colWidth;
    if (s.reduced) d.vDx = dx;
    else {
      d.vDx += (dx - d.vDx) * EASE;
      if (Math.abs(dx - d.vDx) < 0.5) d.vDx = dx;
    }
    d.node.style.transform = `translateX(${d.vDx}px)`;
  }

  function renderLaneResize(d: LaneResizeDrag) {
    const { rect, colWidth } = laneGeom();
    const pointerDay = dayFromX(s.pointer.x, rect, colWidth);
    if (d.edge === "left") {
      d.targetStartDay = Math.min(pointerDay, d.event.endDayIndex);
      d.targetEndDay = d.event.endDayIndex;
    } else {
      d.targetStartDay = d.event.dayIndex;
      d.targetEndDay = Math.max(pointerDay, d.event.dayIndex);
    }
    const t = spanPx(d.targetStartDay, d.targetEndDay, colWidth);
    if (s.reduced) {
      d.vLeft = t.left;
      d.vWidth = t.width;
    } else {
      d.vLeft += (t.left - d.vLeft) * EASE;
      d.vWidth += (t.width - d.vWidth) * EASE;
      if (Math.abs(t.left - d.vLeft) < 0.5) d.vLeft = t.left;
      if (Math.abs(t.width - d.vWidth) < 0.5) d.vWidth = t.width;
    }
    d.node.style.left = `${d.vLeft}px`;
    d.node.style.width = `${d.vWidth}px`;
  }

  // -- rAF loop ------------------------------------------------------------

  function tick() {
    const d = s.drag;
    if (!d) return;
    // nothing — not even auto-scroll — happens before the intent threshold;
    // lane drags (and promoted creates) never scroll the grid
    const inLane =
      d.kind === "lane-create" ||
      d.kind === "lane-move" ||
      d.kind === "lane-resize" ||
      (d.kind === "create" && d.mode === "allday");
    if (d.moved && !inLane) autoScroll();
    // velocity decays toward 0 when the pointer holds still
    s.velocity *= 0.92;
    if (d.moved) {
      if (d.kind === "create") {
        renderDraft(d);
        publish("drag:frame", createFrame(d));
      } else if (d.kind === "move") {
        renderMove(d);
        publish("drag:frame", moveFrame(d));
      } else if (d.kind === "resize") {
        renderResize(d);
        publish("drag:frame", resizeFrame(d));
      } else if (d.kind === "lane-create") {
        const { rect, colWidth } = laneGeom();
        d.curDay = dayFromX(s.pointer.x, rect, colWidth);
        renderLaneDraft(d);
        publish("drag:frame", laneCreateFrame(d));
      } else if (d.kind === "lane-move") {
        renderLaneMove(d);
        publish("drag:frame", laneMoveFrame(d));
      } else {
        renderLaneResize(d);
        publish("drag:frame", laneResizeFrame(d));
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
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    // ctrlKey: macOS ctrl+click fires contextmenu AND pointerdown with
    // button 0 — without this it opens the menu and arms a drag at once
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
    const colWidth = rect.width / vc();
    const day = dayFromX(e.clientX, rect, colWidth);
    const d: CreateDrag = {
      kind: "create",
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      dayIndex: day,
      anchorRawY: e.clientY - rect.top,
      moved: false,
      mode: "timed",
      curDay: day,
      vTop: 0,
      vHeight: 0,
      vLeft: 0,
      vWidth: 0,
    };
    s.drag = d;
    startLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -- lifecycle: lane create ----------------------------------------------

  const onLanePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    if ((e.target as HTMLElement).closest("[data-cal-event]")) return;
    const { rect, colWidth } = laneGeom();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    const day = dayFromX(e.clientX, rect, colWidth);
    const d: LaneCreateDrag = {
      kind: "lane-create",
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      anchorDay: day,
      curDay: day,
      moved: false,
      vLeft: 0,
      vWidth: 0,
    };
    s.drag = d;
    startLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -- lifecycle: move -----------------------------------------------------

  const onEventPointerDown = useCallback((e: React.PointerEvent<HTMLElement>, event: PlacedEvent) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    // A read-only event refuses every gesture that would rewrite it — move,
    // resize, lane-move, lane-resize, ⌥-duplicate. The panel already declines
    // to edit one; without this the grid happily dragged it anyway, which made
    // `readOnly` a suggestion rather than a constraint.
    //
    // It must still be *inspectable*, though: `openEditor` only ever fires
    // from the engine's own pointerup, so bailing outright would make a
    // read-only event unselectable. Run the click half of the gesture by hand,
    // against the same 4px threshold, and skip the drag half entirely.
    if (event.readOnly) {
      e.stopPropagation();
      const el = e.currentTarget as HTMLElement;
      const downX = e.clientX;
      const downY = e.clientY;
      const onUp = (ev: PointerEvent) => {
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
        if (ev.type !== "pointerup") return;
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) < DRAG_THRESHOLD_PX)
          optsRef.current.openEditor(event.id);
      };
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
      return;
    }
    e.stopPropagation();
    const node = e.currentTarget as HTMLElement;
    node.setPointerCapture(e.pointerId);
    const { rect } = geom();
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;

    // all-day chips live in the lane — horizontal move/resize only
    if (event.allDay) {
      const laneEdge = (e.target as HTMLElement).closest<HTMLElement>("[data-lane-edge]")
        ?.dataset.laneEdge as "left" | "right" | undefined;
      const { rect, colWidth } = laneGeom();
      if (laneEdge) {
        const t = spanPx(event.dayIndex, event.endDayIndex, colWidth);
        const d: LaneResizeDrag = {
          kind: "lane-resize",
          edge: laneEdge,
          pointerId: e.pointerId,
          captureEl: node,
          downX: e.clientX,
          downY: e.clientY,
          event,
          node,
          moved: false,
          cancelled: false,
          vLeft: t.left,
          vWidth: t.width,
          targetStartDay: event.dayIndex,
          targetEndDay: event.endDayIndex,
        };
        s.drag = d;
      } else {
        const d: LaneMoveDrag = {
          kind: "lane-move",
          pointerId: e.pointerId,
          captureEl: node,
          downX: e.clientX,
          downY: e.clientY,
          event,
          node,
          ghost: null,
          grabOffsetDays: dayFromX(e.clientX, rect, colWidth) - event.dayIndex,
          moved: false,
          cancelled: false,
          vDx: 0,
          targetStartDay: event.dayIndex,
        };
        s.drag = d;
      }
      startLoop();
      return;
    }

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
        vTop: g().minutesToPx(event.startMin),
        vHeight: g().durationToPx(event.endMin - event.startMin),
        targetStartMin: event.startMin,
        targetEndMin: event.endMin,
      };
      s.drag = d;
      startLoop();
      return;
    }
    const colWidth = rect.width / vc();
    const originTop = g().minutesToPx(event.startMin);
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
      dup: false,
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
        d.vTop = g().minutesToPx(t.startMin);
        d.vHeight = g().durationToPx(t.endMin - t.startMin);
        draft.removeAttribute("hidden");
      }
      publish("drag:start", createFrame(d));
    } else if (d.kind === "lane-create") {
      const laneDraft = optsRef.current.laneDraftRef.current;
      if (laneDraft) {
        const { colWidth } = laneGeom();
        const t = spanPx(d.anchorDay, d.anchorDay, colWidth);
        d.vLeft = t.left;
        d.vWidth = t.width;
        laneDraft.style.left = `${t.left}px`;
        laneDraft.style.width = `${t.width}px`;
        laneDraft.removeAttribute("hidden");
      }
      publish("drag:start", laneCreateFrame(d));
    } else if (d.kind === "lane-resize") {
      d.node.setAttribute("data-resizing", "");
      document.body.setAttribute("data-cal-resizing", "");
      publish("drag:start", laneResizeFrame(d));
    } else if (d.kind === "lane-move") {
      const node = d.node;
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-cal-event");
      ghost.setAttribute("data-cal-ghost", "");
      ghost.style.pointerEvents = "none";
      ghost.style.opacity = "0.4";
      node.parentElement?.insertBefore(ghost, node);
      d.ghost = ghost;
      node.setAttribute("data-dragging", "");
      document.body.setAttribute("data-cal-grabbing", "");
      publish("drag:start", laneMoveFrame(d));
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
      // ⌥ already down at the threshold — start as a duplicate
      if (s.altHeld) setDup(d, true);
      publish("drag:start", moveFrame(d));
    }
  }

  /**
   * ⌥ mid-move toggles duplicate — reversibly. The ghost solidifying to
   * full opacity IS the tell: it's no longer a ghost, it's the original
   * staying put while you carry a copy.
   */
  function setDup(d: MoveDrag, dup: boolean) {
    if (d.dup === dup) return;
    d.dup = dup;
    if (d.ghost) d.ghost.style.opacity = dup ? "1" : "0.4";
    if (dup) {
      d.node.setAttribute("data-duplicating", "");
      document.body.setAttribute("data-cal-duplicating", "");
    } else {
      d.node.removeAttribute("data-duplicating");
      document.body.removeAttribute("data-cal-duplicating");
    }
  }

  // -- finish --------------------------------------------------------------

  function cleanup(d: Drag) {
    stopLoop();
    s.drag = null;
    showGuides([]);
    document.body.removeAttribute("data-cal-grabbing");
    document.body.removeAttribute("data-cal-resizing");
    document.body.removeAttribute("data-cal-duplicating");
    try {
      d.captureEl.releasePointerCapture(d.pointerId);
    } catch {
      /* already released */
    }
  }

  function finishCreate(d: CreateDrag, commit: boolean) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;

    // a promoted create commits as an all-day span
    if (d.mode === "allday") {
      const frame = createFrame(d);
      const lo = Math.min(d.dayIndex, d.curDay);
      const hi = Math.max(d.dayIndex, d.curDay);
      cleanup(d);
      if (!commit) {
        laneDraft?.setAttribute("hidden", "");
        draft?.setAttribute("hidden", "");
        endPublish(frame, true);
        return;
      }
      const id = optsRef.current.commitCreate({
        dayIndex: lo,
        endDayIndex: hi,
        startMin: 0,
        endMin: 0,
        allDay: true,
      });
      endPublish(frame, false);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          laneDraft?.setAttribute("hidden", "");
          optsRef.current.openEditor(id);
        }),
      );
      return;
    }

    const t = createTargets(d);
    const frame = createFrame(d);
    cleanup(d);
    if (!commit || t.endMin - t.startMin < g().minEventMinutes) {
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

  function finishLaneCreate(d: LaneCreateDrag, commit: boolean) {
    const laneDraft = optsRef.current.laneDraftRef.current;
    const frame = laneCreateFrame(d);
    const lo = Math.min(d.anchorDay, d.curDay);
    const hi = Math.max(d.anchorDay, d.curDay);
    cleanup(d);
    if (!commit || !d.moved) {
      laneDraft?.setAttribute("hidden", "");
      endPublish(frame, true);
      if (!d.moved) optsRef.current.onCanvasClick?.();
      return;
    }
    const id = optsRef.current.commitCreate({
      dayIndex: lo,
      endDayIndex: hi,
      startMin: 0,
      endMin: 0,
      allDay: true,
    });
    endPublish(frame, false);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        laneDraft?.setAttribute("hidden", "");
        optsRef.current.openEditor(id);
      }),
    );
  }

  function finishLaneMove(d: LaneMoveDrag, cancelled: boolean) {
    const node = d.node;
    const frame = laneMoveFrame(d);
    cleanup(d);
    const done = () => {
      node.removeAttribute("data-dragging");
      d.ghost?.remove();
    };

    if (cancelled) {
      endPublish(frame, true);
      if (s.reduced) {
        node.style.transform = "";
        done();
        return;
      }
      const anim = node.animate(
        [{ transform: `translateX(${d.vDx}px)` }, { transform: "translateX(0px)" }],
        { duration: SPRING_MS, easing: SPRING },
      );
      anim.onfinish = () => {
        node.style.transform = "";
        done();
      };
      return;
    }

    const { colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const finalDx = (d.targetStartDay - d.event.dayIndex) * colWidth;
    const commit = () => {
      flushSync(() =>
        optsRef.current.commitSpan(d.event.id, {
          dayIndex: d.targetStartDay,
          endDayIndex: d.targetStartDay + span,
        }),
      );
      node.style.transform = "";
      done();
    };
    endPublish(frame, false);
    if (s.reduced || Math.abs(finalDx - d.vDx) < 1) {
      commit();
      return;
    }
    const anim = node.animate(
      [{ transform: `translateX(${d.vDx}px)` }, { transform: `translateX(${finalDx}px)` }],
      { duration: SPRING_MS * 0.6, easing: SPRING },
    );
    anim.onfinish = commit;
  }

  function finishLaneResize(d: LaneResizeDrag, cancelled: boolean) {
    const node = d.node;
    const frame = laneResizeFrame(d);
    cleanup(d);
    const done = () => node.removeAttribute("data-resizing");

    // left/width are React-managed calc() styles — restore concrete values,
    // never "" (same invariant as the grid resize path)
    const restore = (startDay: number, endDay: number) => {
      const cs = chipStyles(startDay, endDay);
      node.style.left = cs.left;
      node.style.width = cs.width;
    };

    if (!d.moved) {
      endPublish(frame, true);
      done();
      return;
    }

    if (cancelled) {
      endPublish(frame, true);
      const { colWidth } = laneGeom();
      const orig = spanPx(d.event.dayIndex, d.event.endDayIndex, colWidth);
      if (s.reduced) {
        restore(d.event.dayIndex, d.event.endDayIndex);
        done();
        return;
      }
      const anim = node.animate(
        [
          { left: `${d.vLeft}px`, width: `${d.vWidth}px` },
          { left: `${orig.left}px`, width: `${orig.width}px` },
        ],
        { duration: SPRING_MS, easing: SPRING },
      );
      anim.onfinish = () => {
        restore(d.event.dayIndex, d.event.endDayIndex);
        done();
      };
      return;
    }

    const { colWidth } = laneGeom();
    const final = spanPx(d.targetStartDay, d.targetEndDay, colWidth);
    const commit = () => {
      flushSync(() =>
        optsRef.current.commitSpan(d.event.id, {
          dayIndex: d.targetStartDay,
          endDayIndex: d.targetEndDay,
        }),
      );
      restore(d.targetStartDay, d.targetEndDay);
      done();
    };
    endPublish(frame, false);
    if (s.reduced || (Math.abs(final.left - d.vLeft) < 1 && Math.abs(final.width - d.vWidth) < 1)) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { left: `${d.vLeft}px`, width: `${d.vWidth}px` },
        { left: `${final.left}px`, width: `${final.width}px` },
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING },
    );
    anim.onfinish = commit;
  }

  function finishMove(d: MoveDrag, cancelled: boolean) {
    const node = d.node;
    const frame = moveFrame(d);
    cleanup(d);

    const done = () => {
      node.removeAttribute("data-dragging");
      node.removeAttribute("data-duplicating");
      d.ghost?.remove();
    };

    // ⌥-drop: the ORIGINAL never moved — the ghost was it all along. Settle
    // the carried copy into the target, commit a clone there, and hand the
    // dragged node back to its origin under the ghost, seamlessly.
    if (d.dup && !cancelled && d.moved) {
      const { colWidth } = geom();
      const finalDx = d.targetDayIndex * colWidth - d.originLeft;
      const finalDy = g().minutesToPx(d.targetStartMin) - d.originTop;
      const commit = () => {
        flushSync(() =>
          optsRef.current.commitDuplicate(d.event.id, {
            dayIndex: d.targetDayIndex,
            startMin: d.targetStartMin,
          }),
        );
        node.style.transform = "";
        if (d.timeEl)
          d.timeEl.textContent = g().formatRange(d.event.startMin, d.event.endMin);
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
      return;
    }

    if (cancelled) {
      // spring home — and restore the label the engine overwrote mid-drag
      // (React's vdom didn't change, so it will never fix it for us)
      const from = `translate(${d.vDx}px, ${d.vDy}px)`;
      const restoreLabel = () => {
        if (d.timeEl)
          d.timeEl.textContent = g().formatRange(d.event.startMin, d.event.endMin);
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
    const finalDy = g().minutesToPx(d.targetStartMin) - d.originTop;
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
      node.style.top = `${g().minutesToPx(startMin)}px`;
      node.style.height = `${Math.max(g().durationToPx(endMin - startMin) - 2, 14)}px`;
      if (d.timeEl) d.timeEl.textContent = g().formatRange(startMin, endMin);
    };

    if (!d.moved) {
      // a still click — the engine never wrote anything; touch nothing
      endPublish(frame, true);
      done();
      return;
    }

    if (cancelled) {
      endPublish(frame, true);
      const origTop = g().minutesToPx(d.event.startMin);
      const origH = Math.max(g().durationToPx(d.event.endMin - d.event.startMin) - 2, 14);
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

    const finalTop = g().minutesToPx(d.targetStartMin);
    const finalH = Math.max(g().durationToPx(d.targetEndMin - d.targetStartMin) - 2, 14);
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
      } else if (d.kind === "lane-create") {
        finishLaneCreate(d, d.moved);
      } else if (d.kind === "resize") {
        const wasClick = !d.moved;
        finishResize(d, d.cancelled);
        // a still click on the handle is just a click on the event
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else if (d.kind === "lane-resize") {
        const wasClick = !d.moved;
        finishLaneResize(d, d.cancelled);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else if (d.kind === "lane-move") {
        const wasClick = !d.moved;
        finishLaneMove(d, d.cancelled || !d.moved);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else {
        const wasClick = !d.moved;
        finishMove(d, d.cancelled || !d.moved);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      }
    }

    function cancelDrag(d: Drag) {
      if (d.kind === "create") finishCreate(d, false);
      else if (d.kind === "lane-create") finishLaneCreate(d, false);
      else if (d.kind === "resize") finishResize(d, true);
      else if (d.kind === "lane-resize") finishLaneResize(d, true);
      else if (d.kind === "lane-move") finishLaneMove(d, true);
      else finishMove(d, true);
    }

    function onCancel(e: PointerEvent) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      cancelDrag(d);
    }

    function onKey(e: KeyboardEvent) {
      const d = s.drag;
      if (e.key === "Alt") {
        s.altHeld = e.type === "keydown";
        // ⌥ on a live MOVE = duplicate (create/resize keep ⌥ = fine snap)
        if (d?.kind === "move" && d.moved) setDup(d, s.altHeld);
      }
      if (!d) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelDrag(d);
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

  return { onCanvasPointerDown, onEventPointerDown, onLanePointerDown };
}
