"use client";

/** use-density — the React binding for `lib/density.ts`. */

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

/** The live density/zoom state and its actions. Safe to call anywhere; the store is module-level. */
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

/** How stale a pointer position may be and still count as "where you're looking". */
const POINTER_FRESH_MS = 2000;

/** Keep the visible time fixed across an `hourHeight` change. */
export function useZoomAnchoredScroll(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  settings: KloqSettings,
): void {
  // scrollTop must be captured BEFORE React's DOM mutation; a layout effect is too late
  const lastScroll = useRef(0);
  const pointer = useRef({ y: 0, t: 0 });
  const prev = useRef({
    hourHeight: settings.hourHeight,
    dayStartMin: settings.dayStartMin,
  });

  // track the element, not the ref: a scroller remount must re-run the subscription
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
