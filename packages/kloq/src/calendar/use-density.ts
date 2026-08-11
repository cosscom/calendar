"use client";

/**
 * use-density — the React binding for `lib/density.ts`.
 *
 *  - `useDensity()` — subscribe to the persisted density/zoom store and get
 *    the actions. SSR-safe: the server snapshot is the defaults; the
 *    persisted value is adopted in a layout effect, before paint.
 *  - `useZoomAnchoredScroll(scrollRef, settings)` — keep the time you were
 *    looking at in place when `hourHeight` changes. `scrollTop` is in pixels,
 *    so without re-anchoring every zoom step shifts the visible time. The
 *    anchor is the pointer when it is over the grid, else the viewport's
 *    vertical centre — never the top edge. The pre-change `scrollTop` must be
 *    captured before React mutates the DOM (a layout effect is already too
 *    late), hence the passive scroll listener maintaining `lastScroll`.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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

  // track the ELEMENT, not the ref: a ref never changes identity, so a
  // scroller remount (view switch) must re-run the subscription below
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    setScrollEl(scrollRef.current);
  });

  useEffect(() => {
    const el = scrollEl;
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
  }, [scrollEl]);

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
