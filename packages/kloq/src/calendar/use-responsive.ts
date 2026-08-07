"use client";

/**
 * use-responsive — the opt-in narrow collapse, wired to a real box.
 *
 * The decision lives in `lib/responsive.ts` (pure, tested); this is the
 * measurement and the seam. Three properties it has to keep, all of them
 * consequences of `view` being genuinely controlled:
 *
 *  1. **It never writes the view itself.** It calls `onRequestView`, which is
 *     the same path the toolbar switcher and ⌘K take, so it lands in
 *     `onViewChange` and a controlled host can simply not honour it. A host
 *     that ignores the request gets its week grid at 320px — their call.
 *  2. **It only undoes what it did.** The pre-collapse view is remembered, and
 *     restored only if the current view is still the one we collapsed *to*.
 *     Pick Agenda by hand while narrow and widening the box leaves you there.
 *  3. **It observes the component's own box, not the viewport.** An embedded
 *     calendar in a 380px sidebar on a 27" monitor is narrow; a media query
 *     would call it wide. `ResizeObserver` on the root is the container query.
 *
 * SSR: the observer cannot run on the server, so the first render is always
 * whatever the host asked for and the collapse (if any) arrives on the first
 * client frame. That is the honest behaviour — the alternative is guessing a
 * width during SSR and hydrating into a mismatch.
 */

import { useEffect, useRef, useState } from "react";
import type { KloqView } from "../lib/calendar-types";
import {
  collapseView,
  isNarrow,
  resolveResponsive,
  restoreView,
  type ResolvedResponsive,
  type ResponsiveSetting,
} from "../lib/responsive";

export interface UseResponsiveViewOptions {
  /** the element whose width decides — normally the calendar root */
  hostRef: React.RefObject<HTMLElement | null>;
  /** the view setting currently in force */
  view: KloqView;
  /** `<Kloq responsive>`; falsy/omitted means this hook does nothing */
  responsive: ResponsiveSetting;
  /**
   * Ask for a different view. MUST be the same function the switcher uses, so
   * the request reports through `onViewChange` like any other.
   */
  onRequestView: (view: KloqView) => void;
}

export interface ResponsiveState {
  /** measured width of the host box, or 0 before the first observation */
  readonly width: number;
  /** below the breakpoint — drives narrow chrome even when collapse is off */
  readonly narrow: boolean;
  readonly config: ResolvedResponsive;
}

export function useResponsiveView({
  hostRef,
  view,
  responsive,
  onRequestView,
}: UseResponsiveViewOptions): ResponsiveState {
  const config = resolveResponsive(responsive);
  const [width, setWidth] = useState(0);

  /* Everything the effect needs that is not width, held in a ref: the effect
     must re-run when the BOX changes, not when the view does, or a collapse
     it just requested would immediately re-enter and fight the host. */
  const live = useRef({ view, onRequestView, config });
  useEffect(() => {
    live.current = { view, onRequestView, config };
    // no dep array: this mirrors the latest render, and it is declared FIRST
    // so the width effect below always reads a current view
  });

  /** what we collapsed away from, and what we collapsed to */
  const collapsed = useRef<{ from: KloqView; to: KloqView } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      setWidth(w);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [hostRef]);

  useEffect(() => {
    const { view: current, onRequestView: request, config: cfg } = live.current;
    if (!cfg.enabled || width <= 0) return;

    const back = restoreView(
      width,
      current,
      collapsed.current?.from ?? null,
      collapsed.current?.to ?? null,
      cfg,
    );
    if (back !== null) {
      collapsed.current = null;
      request(back);
      return;
    }

    const next = collapseView(width, current, cfg);
    if (next !== null && next !== current) {
      // remember the first collapse only: crossing the breakpoint twice in a
      // resize drag must not overwrite the original view with the collapsed one
      collapsed.current ??= { from: current, to: next };
      collapsed.current.to = next;
      request(next);
    }
  }, [width]);

  return { width, narrow: isNarrow(width, config), config };
}
