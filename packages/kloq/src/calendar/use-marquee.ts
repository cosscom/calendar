"use client";

/**
 * use-marquee — drag a box over the grid to select the events it touches.
 *
 * **Why ⌘/Ctrl-drag and not plain drag.** Dragging on empty grid CREATES an
 * event, and creating is by an order of magnitude the more common thing to
 * want; a calendar that marquee-selects by default is a calendar you can't
 * make an appointment in. So the marquee takes a modifier, and the choice is
 * forced almost all the way:
 *
 *  - `⌥` is spoken for twice over — fine snap during create/resize, duplicate
 *    during move — and the engine reads `altKey` every frame.
 *  - `⇧` is *extend the selection*, which the marquee needs as its own
 *    additive modifier. Spending it on "start a marquee" would leave no way
 *    to say "and also these".
 *  - `⌘/Ctrl` already means **toggle this into the selection** on click, so
 *    ⌘-drag reading as "select a region" is the same idea with a bigger
 *    target — the Figma and Finder reading. It also costs nothing: ⌘ has no
 *    meaning during create today, and the engine already refuses to arm a
 *    drag on `ctrlKey` (macOS fires it alongside the context menu).
 *
 * So: **⌘/Ctrl-drag marquees; add ⇧ to keep what was already selected.**
 *
 * Engine discipline, matched deliberately (see `use-drag-engine`):
 *  - pointerdown + `setPointerCapture`, one state object, one rAF loop
 *  - **nothing appears before the 4px intent threshold** — a ⌘-click that
 *    never moves is a ⌘-click, and must stay one
 *  - the box and the live highlight are DIRECT DOM WRITES; React sees exactly
 *    one state update, on pointerup
 *  - capture-phase Escape cancels, restoring the pre-drag selection
 *  - reduced motion drops the entrance fade (the box itself tracks the
 *    pointer 1:1 either way — magnetism would be a lie about where you're
 *    pointing)
 *
 * It is NOT inside `use-drag-engine`, and that's a considered call: the
 * marquee shares the *discipline* but none of the *machinery* — no snapping,
 * no ghost, no weld, no settle spring, and above all no store commit. Adding
 * a seventh member to that file's `Drag` union would mean threading a
 * non-mutating gesture through six `finish*` paths that all end in a commit.
 * The one thing the two must agree on is that only one of them runs, and that
 * is enforced where the pointer arrives: `week-grid` offers the event to the
 * marquee first, and only calls the engine if it declines.
 */

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import type React from "react";
import { DRAG_THRESHOLD_PX, type PlacedEvent } from "../lib/calendar-types";
import { eventsInMarquee, type MarqueeRect } from "../lib/selection";
import { useKloqSettings } from "./settings-context";
import { isToggleModifier } from "./use-selection";

/** px from the scroll edge where auto-scroll engages (engine constants). */
const EDGE_ZONE = 56;
const EDGE_MAX_V = 14;

const reducedMotion = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface MarqueeOptions {
  /** the grid canvas — every coordinate here is relative to it */
  canvasRef: RefObject<HTMLElement | null>;
  /** the absolutely-positioned box the marquee draws into */
  boxRef: RefObject<HTMLElement | null>;
  /** the grid's scroll container, for edge auto-scroll */
  scrollRef?: RefObject<HTMLElement | null>;
  /** visible column count */
  dayCount: number;
  /** live placements — read per frame, so this must be cheap */
  getEvents: () => readonly PlacedEvent[];
  /** the one React update: the ids the box ended up touching */
  onCommit: (ids: string[], additive: boolean) => void;
}

interface MarqueeState {
  pointerId: number;
  captureEl: HTMLElement;
  /** anchor in CANVAS coordinates, so scrolling mid-drag doesn't drag it */
  anchorX: number;
  anchorY: number;
  /** viewport pointer, updated by pointermove, sampled by the loop */
  clientX: number;
  clientY: number;
  additive: boolean;
  moved: boolean;
  cancelled: boolean;
  raf: number;
  /** ids currently painted as hits, and their pre-paint inline styles */
  painted: Map<string, string>;
  hits: string[];
}

export interface MarqueeHandle {
  /**
   * Offer a canvas pointerdown to the marquee. Returns `true` when it took
   * the gesture, in which case the caller must NOT hand it to the drag
   * engine.
   */
  tryStart(e: React.PointerEvent<HTMLElement>): boolean;
  /** true while a marquee is armed or live — the grid suppresses its click */
  isActive(): boolean;
}

/** The selection outline painted live on a hit block, restored on drop. */
const HIT_OUTLINE = "2px solid var(--color-ring)";

export function useMarquee(opts: MarqueeOptions): MarqueeHandle {
  const g = useKloqSettings();
  const o = useRef(opts);
  o.current = opts;
  const gRef = useRef(g);
  gRef.current = g;
  const s = useRef<MarqueeState | null>(null);

  const paint = useCallback((ids: string[]) => {
    const st = s.current;
    const canvas = o.current.canvasRef.current;
    if (!st || !canvas) return;
    const next = new Set(ids);
    for (const [id, prev] of st.painted) {
      if (next.has(id)) continue;
      const el = canvas.querySelector<HTMLElement>(
        `[data-cal-event="${CSS.escape(id)}"]`,
      );
      // restore the EXACT inline value we found, never a blanket ""
      if (el) el.style.outline = prev;
      st.painted.delete(id);
    }
    for (const id of ids) {
      if (st.painted.has(id)) continue;
      const el = canvas.querySelector<HTMLElement>(
        `[data-cal-event="${CSS.escape(id)}"]`,
      );
      if (!el) continue;
      st.painted.set(id, el.style.outline);
      el.style.outline = HIT_OUTLINE;
      el.style.outlineOffset = "1px";
    }
  }, []);

  const unpaint = useCallback(() => {
    const st = s.current;
    const canvas = o.current.canvasRef.current;
    if (!st) return;
    for (const [id, prev] of st.painted) {
      const el = canvas?.querySelector<HTMLElement>(
        `[data-cal-event="${CSS.escape(id)}"]`,
      );
      if (el) {
        el.style.outline = prev;
        el.style.outlineOffset = "";
      }
    }
    st.painted.clear();
  }, []);

  const teardown = useCallback(() => {
    const st = s.current;
    if (!st) return;
    cancelAnimationFrame(st.raf);
    unpaint();
    const box = o.current.boxRef.current;
    if (box) box.hidden = true;
    try {
      st.captureEl.releasePointerCapture(st.pointerId);
    } catch {
      // capture already gone (pointercancel) — nothing to release
    }
    s.current = null;
  }, [unpaint]);

  /** One frame: read the pointer, write the box, repaint the hit set. */
  const frame = useCallback(() => {
    const st = s.current;
    const canvas = o.current.canvasRef.current;
    const box = o.current.boxRef.current;
    if (!st || !canvas || !box) return;

    // edge auto-scroll, ramped exactly like the engine's
    const scroller = o.current.scrollRef?.current;
    if (scroller && st.moved) {
      const r = scroller.getBoundingClientRect();
      const above = st.clientY - r.top;
      const below = r.bottom - st.clientY;
      if (above < EDGE_ZONE)
        scroller.scrollTop -= ((EDGE_ZONE - above) / EDGE_ZONE) * EDGE_MAX_V;
      else if (below < EDGE_ZONE)
        scroller.scrollTop += ((EDGE_ZONE - below) / EDGE_ZONE) * EDGE_MAX_V;
    }

    const rect = canvas.getBoundingClientRect();
    const x = st.clientX - rect.left;
    const y = st.clientY - rect.top;
    const m: MarqueeRect = { x1: st.anchorX, y1: st.anchorY, x2: x, y2: y };

    const left = Math.min(m.x1, m.x2);
    const top = Math.min(m.y1, m.y2);
    box.style.transform = `translate(${left}px, ${top}px)`;
    box.style.width = `${Math.abs(m.x2 - m.x1)}px`;
    box.style.height = `${Math.abs(m.y2 - m.y1)}px`;

    st.hits = eventsInMarquee(m, o.current.getEvents(), {
      dayCount: o.current.dayCount,
      width: rect.width,
      minutesToPx: gRef.current.minutesToPx,
    });
    paint(st.hits);
    st.raf = requestAnimationFrame(frame);
  }, [paint]);

  /** Cross the intent threshold: only now does anything become visible. */
  const engage = useCallback(() => {
    const st = s.current;
    const box = o.current.boxRef.current;
    if (!st || !box) return;
    st.moved = true;
    box.hidden = false;
    if (!reducedMotion())
      box.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 90,
        easing: "ease-out",
      });
  }, []);

  const tryStart = useCallback(
    (e: React.PointerEvent<HTMLElement>): boolean => {
      if (e.button !== 0) return false;
      // ⌘ (Ctrl off Apple) arms the marquee; ⇧ alone does not — it extends a
      // click, and a bare ⇧-drag on empty grid must keep creating an event
      if (!isToggleModifier(e)) return false;
      if (s.current) return false;
      const canvas = o.current.canvasRef.current;
      if (!canvas) return false;
      const rect = canvas.getBoundingClientRect();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      s.current = {
        pointerId: e.pointerId,
        captureEl: el,
        anchorX: e.clientX - rect.left,
        anchorY: e.clientY - rect.top,
        clientX: e.clientX,
        clientY: e.clientY,
        additive: e.shiftKey,
        moved: false,
        cancelled: false,
        raf: 0,
        painted: new Map(),
        hits: [],
      };
      // the loop runs from the start so the threshold check has fresh
      // pointer data, but writes nothing until `moved`
      s.current.raf = requestAnimationFrame(frame);
      return true;
    },
    [frame],
  );

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const st = s.current;
      if (!st || e.pointerId !== st.pointerId) return;
      st.clientX = e.clientX;
      st.clientY = e.clientY;
      if (st.moved) return;
      const canvas = o.current.canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dist = Math.hypot(
        e.clientX - rect.left - st.anchorX,
        e.clientY - rect.top - st.anchorY,
      );
      if (dist >= DRAG_THRESHOLD_PX) engage();
    }

    function onUp(e: PointerEvent) {
      const st = s.current;
      if (!st || e.pointerId !== st.pointerId) return;
      const { moved, cancelled, hits, additive } = st;
      teardown();
      // a ⌘-click that never crossed the threshold selects nothing and,
      // crucially, does not clear — it was a click, and the grid's own
      // click handler owns what that means
      if (moved && !cancelled) o.current.onCommit(hits, additive);
    }

    function onCancel(e: PointerEvent) {
      const st = s.current;
      if (!st || e.pointerId !== st.pointerId) return;
      teardown();
    }

    function onKey(e: KeyboardEvent) {
      const st = s.current;
      if (!st || e.key !== "Escape") return;
      // capture phase, like the engine's: nothing focused may swallow the
      // cancel and leave a live marquee behind
      e.preventDefault();
      e.stopImmediatePropagation();
      st.cancelled = true;
      teardown();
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
      teardown();
    };
  }, [engage, teardown]);

  return {
    tryStart,
    isActive: () => s.current !== null,
  };
}
