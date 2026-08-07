"use client";

/**
 * use-density — the React binding for `lib/density.ts`, plus the one detail
 * that decides whether zoom feels good or broken: where you are afterwards.
 *
 * Two hooks:
 *
 *  - `useDensity()` — subscribe to the persisted density/zoom store and get
 *    the actions (`zoomIn`, `zoomOut`, `resetZoom`, `setDensity`). SSR-safe:
 *    the server snapshot is always the defaults, and the persisted value is
 *    adopted in a layout effect, which is still before paint.
 *  - `useZoomAnchoredScroll(scrollRef, settings)` — keep the time you were
 *    looking at where it was when `hourHeight` changes.
 *
 * ## The anchoring, and why it is not optional
 *
 * A scroller keeps its `scrollTop` in PIXELS across a content-height change.
 * Double the hour height and 480px still means 480px — which used to be 7:30am
 * and is now 3:45am. Every zoom step throws you toward the top of the day, and
 * three steps in you have no idea where you are. It reads as a bug even though
 * every number involved is "correct".
 *
 * So: read the minute under an anchor point BEFORE the change, and put that
 * minute back under the same anchor point after. The anchor is the pointer
 * when a pointer is actually over the grid (⌘K's zoom entries and the toolbar
 * buttons are clicked with one), and the viewport's vertical centre otherwise
 * (a keyboard `⇧⌘.` has no cursor to speak of, and the centre is what you are
 * reading). Not the top edge: anchoring to the top makes the thing you are
 * looking at drift downward off the screen as you zoom in.
 *
 * The pre-change `scrollTop` has to be captured before React mutates the DOM,
 * because a layout effect already runs after it — hence the passive scroll
 * listener maintaining `lastScroll`. It costs one ref write per scroll event
 * and nothing per frame.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { KloqSettings } from "../lib/calendar-config";
import {
  anchoredScrollTop,
  applyDensityAttribute,
  DENSITIES,
  getDensityState,
  getServerDensityState,
  hydrateDensity,
  isDefaultZoom,
  minuteUnderAnchor,
  setDensity as setDensityStore,
  setZoom as setZoomStore,
  subscribeDensity,
  zoomBy as zoomByStore,
  zoomLabel,
  ZOOM_MAX,
  ZOOM_MIN,
  resetZoom as resetZoomStore,
  type DensityState,
  type KloqDensity,
} from "../lib/density";

export interface DensityControls extends DensityState {
  /** `"125%"` — for a readout or a ⌘K item's trailing hint */
  readonly zoomLabel: string;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
  readonly isDefaultZoom: boolean;
  setDensity: (density: KloqDensity) => void;
  toggleDensity: () => void;
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
}

/**
 * The live density/zoom state and its actions.
 *
 * Safe to call from anywhere — the store is module-level (like the theme), so
 * a ⌘K entry, a toolbar button and the keyboard layer all drive the same
 * state without any of them being inside the calendar's tree.
 */
export function useDensity(): DensityControls {
  const state = useSyncExternalStore(
    subscribeDensity,
    getDensityState,
    getServerDensityState,
  );

  /* Adopt the persisted value before the browser paints. A layout effect and
     not an inline `<script>`: the number reaches the DOM as an inline custom
     property on a React-owned element, which any pre-hydration write would be
     overwritten by. The density ATTRIBUTE half does get an inline script —
     see `DENSITY_RESTORE_SCRIPT` — because that one lives on <html>. */
  useLayoutEffect(() => {
    hydrateDensity();
    applyDensityAttribute(getDensityState().density);
  }, []);

  const setDensity = useCallback((d: KloqDensity) => {
    setDensityStore(d);
  }, []);

  const toggleDensity = useCallback(() => {
    const cur = getDensityState().density;
    setDensityStore(DENSITIES[(DENSITIES.indexOf(cur) + 1) % DENSITIES.length]);
  }, []);

  return useMemo(
    () => ({
      ...state,
      zoomLabel: zoomLabel(state.zoom),
      canZoomIn: state.zoom < ZOOM_MAX,
      canZoomOut: state.zoom > ZOOM_MIN,
      isDefaultZoom: isDefaultZoom(state.zoom),
      setDensity,
      toggleDensity,
      setZoom: (z: number) => void setZoomStore(z),
      zoomIn: () => void zoomByStore(1),
      zoomOut: () => void zoomByStore(-1),
      resetZoom: () => void resetZoomStore(),
    }),
    [state, setDensity, toggleDensity],
  );
}

/* ── zoom-anchored scrolling ──────────────────────────────────────────── */

/** How stale a pointer position may be and still count as "where you're looking". */
const POINTER_FRESH_MS = 2000;

/**
 * Keep the visible time fixed across an `hourHeight` change.
 *
 * Wire it next to the scroller. It does nothing at all until `hourHeight`
 * actually changes, so a calendar that never zooms pays one ref write per
 * scroll event and nothing else.
 */
export function useZoomAnchoredScroll(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  settings: KloqSettings,
): void {
  /** last-known scrollTop, captured BEFORE React's DOM mutation */
  const lastScroll = useRef(0);
  /** last-known pointer y in client coords, and when we saw it */
  const pointer = useRef({ y: 0, t: 0 });
  /** the scale in force at the previous commit */
  const prev = useRef({
    hourHeight: settings.hourHeight,
    dayStartMin: settings.dayStartMin,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    lastScroll.current = el.scrollTop;
    const onScroll = () => {
      lastScroll.current = el.scrollTop;
    };
    const onPointer = (e: PointerEvent) => {
      pointer.current = { y: e.clientY, t: performance.now() };
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointermove", onPointer, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", onPointer);
    };
    // re-bound whenever the scroller element itself is replaced (view switch)
  }, [scrollRef, settings.hourHeight]);

  useLayoutEffect(() => {
    const before = prev.current;
    prev.current = {
      hourHeight: settings.hourHeight,
      dayStartMin: settings.dayStartMin,
    };
    if (before.hourHeight === settings.hourHeight) return;
    const el = scrollRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const p = pointer.current;
    const fresh =
      p.t > 0 &&
      performance.now() - p.t < POINTER_FRESH_MS &&
      p.y >= rect.top &&
      p.y <= rect.bottom;
    /* The anchor: the pointer if it is genuinely over the grid, else the
       middle of what you can see. Never the top edge — anchoring there makes
       the block you are looking at slide off the bottom as you zoom in. */
    const anchorOffset = fresh ? p.y - rect.top : rect.height / 2;

    const anchorMin = minuteUnderAnchor({
      scrollTop: lastScroll.current,
      anchorOffset,
      hourHeight: before.hourHeight,
      dayStartMin: before.dayStartMin,
    });

    el.scrollTop = anchoredScrollTop({
      anchorMin,
      anchorOffset,
      minutesToPx: settings.minutesToPx,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    });
    lastScroll.current = el.scrollTop;
  }, [scrollRef, settings]);
}
